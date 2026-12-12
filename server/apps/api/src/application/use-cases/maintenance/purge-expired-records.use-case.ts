import { right } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import type { Repositories, UnitOfWork } from "@/application/ports/unit-of-work";

/** Nome do job no JobLock: uma réplica por vez. */
export const PURGE_EXPIRED_RECORDS_JOB = "purge-expired-records";

const HOUR_MS = 60 * 60 * 1000;

export interface RetentionPolicy {
  /** Mensagens do outbox **publicadas** há mais que isto (as pendentes ficam sempre). */
  outboxHours: number;
  /** Registros da inbox processados há mais que isto. Maior que a janela de reentrega. */
  inboxHours: number;
  /** Idempotency keys criadas há mais que isto: a mesma chave passa a valer como nova. */
  idempotencyKeyHours: number;
  /** Linhas apagadas por transação: lotes curtos não seguram locks nem incham o WAL de uma vez. */
  batchSize: number;
}

export interface PurgeResult {
  outbox: number;
  inbox: number;
  idempotencyKeys: number;
  /** true = outra réplica estava limpando; esta parou sem terminar (a outra termina). */
  skipped: boolean;
}

type Target = keyof Omit<PurgeResult, "skipped">;

/**
 * Retenção das tabelas técnicas (outbox, inbox, idempotency_keys). Elas crescem a cada pedido
 * e evento, e o valor de cada linha acaba depois de uma janela: o relay já publicou, a
 * reentrega já não acontece, o cliente já não repete a requisição.
 *
 * Apaga em lotes de `batchSize`, cada lote numa transação curta que antes pega o `JobLock`
 * (advisory lock da transação): se outra réplica estiver com ele, esta para e devolve
 * `skipped`. O corte é calculado uma vez, no início: o que vencer durante a rodada fica para a
 * próxima.
 */
export class PurgeExpiredRecords {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly retention: RetentionPolicy,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async execute(): Promise<PurgeResult> {
    const now = this.clock.now().getTime();
    const cutoff = (hours: number) => new Date(now - hours * HOUR_MS);
    const { batchSize } = this.retention;

    const targets: [Target, (repositories: Repositories) => Promise<number>][] = [
      ["outbox", ({ outbox }) => outbox.deletePublishedBefore(cutoff(this.retention.outboxHours), batchSize)],
      ["inbox", ({ inbox }) => inbox.deleteProcessedBefore(cutoff(this.retention.inboxHours), batchSize)],
      [
        "idempotencyKeys",
        ({ idempotencyKeys }) =>
          idempotencyKeys.deleteCreatedBefore(cutoff(this.retention.idempotencyKeyHours), batchSize),
      ],
    ];

    const result: PurgeResult = { outbox: 0, inbox: 0, idempotencyKeys: 0, skipped: false };
    for (const [target, purgeBatch] of targets) {
      for (;;) {
        const deleted = await this.unitOfWork.run(async (repositories) => {
          if (!(await repositories.jobLocks.tryAcquire(PURGE_EXPIRED_RECORDS_JOB))) {
            return right(null);
          }
          return right(await purgeBatch(repositories));
        });
        const count = deleted.value;
        if (count === null) {
          result.skipped = true;
          this.logger.info("retention.purge_skipped", { ...result });
          return result;
        }
        result[target] += count;
        if (count < batchSize) break; // lote parcial: acabou o que venceu nesta tabela
      }
    }

    this.logger.info("retention.purged", { ...result });
    return result;
  }
}
