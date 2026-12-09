import { right } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type {
  EventPublisher,
  OutboundMessage,
} from "@/application/ports/event-publisher";
import type { Logger } from "@/application/ports/logger";
import type { OutboxMessage } from "@/application/ports/outbox";
import type { UnitOfWork } from "@/application/ports/unit-of-work";

export interface PublishOutboxBatchResult {
  /** Quantas pendentes foram pegas (travadas) neste lote. */
  claimed: number;
  /** Quantas foram confirmadas pelo broker e marcadas como publicadas. */
  published: number;
  /** true se uma publicação falhou: o lote parou ali e o resto continua pendente. */
  failed: boolean;
}

/**
 * Um lote do relay do outbox: pega pendentes, publica e marca como publicadas.
 *
 * Tudo numa UnitOfWork: o `FOR UPDATE SKIP LOCKED` do claimPending só vale enquanto a
 * transação está aberta, então um segundo relay em paralelo pula este lote em vez de publicar
 * em dobro. É a exceção consciente à regra de não fazer I/O externo dentro do `run`.
 *
 * Garantia at-least-once: se o processo cair depois do confirm e antes do commit, as mensagens
 * voltam a ficar pendentes e são publicadas de novo (os consumers deduplicam pelo messageId).
 *
 * Na primeira falha de publicação o lote para: as anteriores são marcadas, a que falhou e as
 * seguintes ficam para o próximo lote, na mesma ordem. Broker fora do ar não é erro do lote
 * (devolve `failed`); erro de banco sobe como exceção.
 */
export class PublishOutboxBatch {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly publisher: EventPublisher,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async execute(batchSize: number): Promise<PublishOutboxBatchResult> {
    const result = await this.unitOfWork.run(async ({ outbox }) => {
      const pending = await outbox.claimPending(batchSize);

      const published: string[] = [];
      let failure: { message: OutboxMessage; err: unknown } | null = null;
      for (const message of pending) {
        try {
          await this.publisher.publish(toOutbound(message));
          published.push(message.id);
        } catch (err) {
          failure = { message, err };
          break;
        }
      }

      await outbox.markPublished(published, this.clock.now());
      return right({ claimed: pending.length, published, failure });
    });

    const { claimed, published, failure } = result.value;
    if (published.length > 0) {
      this.logger.debug("outbox.published", { count: published.length });
    }
    if (failure) {
      this.logger.warn("outbox.publish_failed", {
        messageId: failure.message.id,
        type: failure.message.type,
        pending: claimed - published.length,
        err: failure.err,
      });
    }
    return { claimed, published: published.length, failed: failure !== null };
  }
}

function toOutbound(message: OutboxMessage): OutboundMessage {
  return {
    messageId: message.id,
    routingKey: message.type,
    aggregateId: message.aggregateId,
    occurredAt: message.createdAt,
    payload: message.payload,
    headers: message.headers,
  };
}
