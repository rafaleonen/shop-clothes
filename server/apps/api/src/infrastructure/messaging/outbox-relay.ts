import type { Logger } from "@/application/ports/logger";
import type { PublishOutboxBatch } from "@/application/use-cases/outbox/publish-outbox-batch.use-case";

export interface OutboxRelayOptions {
  /** Espera entre lotes quando não há mais pendentes (ou depois de uma falha). */
  intervalMs: number;
  /** Máximo de mensagens por lote (e por transação). */
  batchSize: number;
}

/**
 * Loop do relay do outbox (polling). A regra de cada lote está no caso de uso PublishOutboxBatch;
 * aqui fica só o "quando":
 * - lote cheio e sem falha → roda de novo na hora (ainda pode haver pendentes);
 * - lote parcial, vazio ou com falha → espera `intervalMs`;
 * - exceção (ex.: banco fora do ar) → loga e espera `intervalMs`; o loop não morre.
 *
 * Shutdown: `stop()` acorda o loop se ele estiver esperando e aguarda o lote em andamento
 * terminar (commit ou rollback). Chame antes de fechar o Postgres e o RabbitMQ.
 */
export class OutboxRelay {
  private running = false;
  private loop: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private wake: (() => void) | null = null;

  constructor(
    private readonly publishBatch: PublishOutboxBatch,
    private readonly options: OutboxRelayOptions,
    private readonly logger: Logger,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop = this.run();
    this.logger.info("outbox.relay_started", { ...this.options });
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.wake?.();
    await this.loop;
    this.logger.info("outbox.relay_stopped");
  }

  private async run(): Promise<void> {
    while (this.running) {
      let drainAgain = false;
      try {
        const result = await this.publishBatch.execute(this.options.batchSize);
        drainAgain =
          !result.failed && result.claimed === this.options.batchSize;
      } catch (err) {
        this.logger.error("outbox.relay_batch_failed", { err });
      }
      // stop() pode ter sido chamado durante o lote: não começa a esperar à toa.
      if (!drainAgain && this.isRunning()) await this.sleep();
    }
  }

  // Método (e não `this.running` direto) porque o TS estreita a flag dentro do while.
  private isRunning(): boolean {
    return this.running;
  }

  private sleep(): Promise<void> {
    return new Promise<void>((resolve) => {
      this.wake = resolve;
      this.timer = setTimeout(resolve, this.options.intervalMs);
    }).then(() => {
      this.wake = null;
      this.timer = null;
    });
  }
}
