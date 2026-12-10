import type { Logger } from "@/application/ports/logger";

export interface PeriodicJobOptions {
  /** Nome nos logs (`job`). */
  name: string;
  /** Espera entre o fim de uma execução e o início da próxima. */
  intervalMs: number;
}

/**
 * Roda uma tarefa de tempos em tempos dentro do processo (ex.: a limpeza por retenção). A regra
 * fica no caso de uso; aqui só o "quando", como no OutboxRelay:
 * - a primeira execução é logo no `start()`; as seguintes, `intervalMs` depois do fim da anterior
 *   (nunca duas ao mesmo tempo no mesmo processo; entre réplicas, quem garante é o caso de uso);
 * - exceção (ex.: banco fora do ar) → loga e espera o próximo intervalo; o loop não morre.
 *
 * Shutdown: `stop()` acorda o loop se ele estiver esperando e aguarda a execução em andamento.
 * Chame antes de fechar o Postgres.
 */
export class PeriodicJob {
  private running = false;
  private loop: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private wake: (() => void) | null = null;

  constructor(
    private readonly task: () => Promise<unknown>,
    private readonly options: PeriodicJobOptions,
    private readonly logger: Logger,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop = this.run();
    this.logger.info("job.started", { job: this.options.name, intervalMs: this.options.intervalMs });
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.wake?.();
    await this.loop;
    this.logger.info("job.stopped", { job: this.options.name });
  }

  private async run(): Promise<void> {
    while (this.running) {
      try {
        await this.task();
      } catch (err) {
        this.logger.error("job.failed", { job: this.options.name, err });
      }
      // stop() pode ter sido chamado durante a execução: não começa a esperar à toa.
      if (this.isRunning()) await this.sleep();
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
