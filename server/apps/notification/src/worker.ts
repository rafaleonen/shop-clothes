import { Redis } from "ioredis";
import nodemailer from "nodemailer";
import pg from "pg";
import { loadEnv } from "@/config/env";
import { PgRecipientDirectory } from "@/infrastructure/pg-recipient-directory";
import { RedisDeduplicator } from "@/infrastructure/redis-deduplicator";
import { connectRabbitMq } from "@/messaging/rabbitmq-connection";
import { RabbitMqConsumer } from "@/messaging/rabbitmq-consumer";
import { emailQueue, pushQueue } from "@/messaging/topology";
import { EmailNotifier } from "@/notifications/email-notifier";
import { NtfyNotifier } from "@/notifications/ntfy-notifier";
import { OrderNotificationHandler } from "@/notifications/order-notification.handler";
import { createLogger } from "@/shared/logger";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: env.LOG_PRETTY });

// Só leitura: poucas conexões bastam.
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 4 });
pool.on("error", (err) => logger.error({ err }, "postgres.pool_error"));

const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });
redis.on("error", (err) => logger.error({ err }, "redis.error"));

// Mailpit: sem autenticação e sem STARTTLS.
const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  ignoreTLS: true,
});

const recipients = new PgRecipientDirectory(pool);
const dedup = new RedisDeduplicator(redis, env.NOTIFICATION_DEDUP_TTL_SECONDS);
const consumerOptions = {
  prefetch: env.RABBITMQ_PREFETCH,
  maxRetries: env.RABBITMQ_MAX_RETRIES,
  retryDelayMs: env.RABBITMQ_RETRY_DELAY_MS,
};

const consumers = [
  { queue: emailQueue, notifier: new EmailNotifier(transporter, env.MAIL_FROM) },
  { queue: pushQueue, notifier: new NtfyNotifier(env.NTFY_URL) },
].map(
  ({ queue, notifier }) =>
    new RabbitMqConsumer(
      queue,
      new OrderNotificationHandler({ notifier, recipients, dedup, logger }),
      consumerOptions,
      logger,
    ),
);

const connection = await connectRabbitMq({ url: env.RABBITMQ_URL, participants: consumers, logger });
logger.info({ queues: [emailQueue.queue, pushQueue.queue] }, "notification.started");

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "notification.shutting_down");
  // Para de receber e espera as mensagens em andamento antes de fechar o que elas usam.
  await Promise.all(consumers.map((consumer) => consumer.stop()));
  await connection.close().catch((err: unknown) => logger.error({ err }, "rabbitmq.close_failed"));
  transporter.close();
  await Promise.allSettled([pool.end(), redis.quit()]);
  process.exit(0);
}

process.on("SIGTERM", (signal) => void shutdown(signal));
process.on("SIGINT", (signal) => void shutdown(signal));
