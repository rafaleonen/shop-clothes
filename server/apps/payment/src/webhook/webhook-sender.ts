import type { WebhookEvent, WebhookNotifier } from "@/gateway/types";
import type { Logger } from "@/shared/logger";
import type { Scheduler } from "@/shared/scheduler";

export interface WebhookSenderOptions {
  url: string;
  timeoutMs: number;
  /** Atraso antes de cada nova tentativa: N valores = até N + 1 tentativas. */
  retryDelaysMs: readonly number[];
  scheduler: Scheduler;
  logger: Logger;
  fetch?: typeof fetch;
}

/**
 * Entrega o webhook com at-least-once: qualquer resposta fora de 2xx, timeout ou erro de rede
 * agenda uma nova tentativa (backoff pela lista de atrasos). Esgotou, loga e desiste: o estado
 * continua disponível em `GET /payments/{id}` / `GET /refunds/{id}`.
 */
export class WebhookSender implements WebhookNotifier {
  private readonly fetch: typeof fetch;

  constructor(private readonly options: WebhookSenderOptions) {
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  send(event: WebhookEvent, traceparent?: string): void {
    this.options.scheduler.schedule(0, () => this.attempt(event, 1, traceparent));
  }

  private async attempt(event: WebhookEvent, attempt: number, traceparent?: string): Promise<void> {
    const { url, retryDelaysMs, scheduler, logger } = this.options;
    const log = { eventId: event.id, type: event.type, attempt };

    const failure = await this.post(event, attempt, traceparent);
    if (failure === null) {
      logger.info(log, "webhook.delivered");
      return;
    }

    const delay = retryDelaysMs[attempt - 1];
    if (delay === undefined) {
      logger.error({ ...log, url, failure }, "webhook.gave_up");
      return;
    }

    logger.warn({ ...log, url, failure, retryInMs: delay }, "webhook.retry_scheduled");
    scheduler.schedule(delay, () => this.attempt(event, attempt + 1, traceparent));
  }

  /** Faz o POST. Devolve `null` no sucesso ou a descrição da falha. */
  private async post(event: WebhookEvent, attempt: number, traceparent?: string): Promise<string | null> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "webhook-id": event.id,
      "webhook-attempt": String(attempt),
    };
    if (traceparent !== undefined) headers.traceparent = traceparent;

    try {
      const response = await this.fetch(this.options.url, {
        method: "POST",
        headers,
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      // Descarta o corpo para liberar a conexão.
      await response.body?.cancel();
      return response.ok ? null : `HTTP ${response.status}`;
    } catch (error) {
      return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    }
  }
}
