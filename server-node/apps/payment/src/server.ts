import { createApp } from "@/app";
import { loadEnv } from "@/config/env";
import { InMemoryIdempotencyStore } from "@/gateway/idempotency";
import { PaymentGateway } from "@/gateway/payment-gateway";
import { InMemoryGatewayStore } from "@/gateway/store";
import { systemClock } from "@/shared/clock";
import { randomIds } from "@/shared/ids";
import { createLogger } from "@/shared/logger";
import { TimerScheduler } from "@/shared/scheduler";
import { WebhookSender } from "@/webhook/webhook-sender";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: env.LOG_PRETTY });

const scheduler = new TimerScheduler((error: unknown) => {
  logger.error({ err: error }, "scheduler.task_failed");
});

const webhooks = new WebhookSender({
  url: env.WEBHOOK_URL,
  timeoutMs: env.WEBHOOK_TIMEOUT_MS,
  retryDelaysMs: env.WEBHOOK_RETRY_DELAYS_MS,
  scheduler,
  logger,
});

const gateway = new PaymentGateway({
  store: new InMemoryGatewayStore(),
  idempotency: new InMemoryIdempotencyStore(),
  scheduler,
  webhooks,
  clock: systemClock,
  ids: randomIds,
  logger,
  processingDelayMs: env.PROCESSING_DELAY_MS,
  failureRate: env.FAILURE_RATE,
});

const app = createApp({
  gateway,
  logger,
  latencyMs: env.LATENCY_MS,
  retryAfterSeconds: env.RETRY_AFTER_SECONDS,
});

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, webhookUrl: env.WEBHOOK_URL, processingDelayMs: env.PROCESSING_DELAY_MS },
    "payment.listening",
  );
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "payment.shutting_down");

  // Estado em memória: o que ainda não rodou (processamentos e novas tentativas do webhook) se perde.
  const cancelled = scheduler.cancelAll();
  if (cancelled > 0) logger.warn({ cancelled }, "payment.pending_tasks_cancelled");

  server.close((error) => {
    if (error) logger.error({ err: error }, "payment.close_failed");
    process.exit(error ? 1 : 0);
  });
  server.closeIdleConnections();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
