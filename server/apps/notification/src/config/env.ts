import { z } from "zod";

const booleanFlag = z.enum(["true", "false"]).transform((value) => value === "true");

const envSchema = z.object({
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  LOG_PRETTY: booleanFlag.default(false),
  RABBITMQ_URL: z.url().default("amqp://app:app@localhost:5672"),
  /** Mensagens entregues ao mesmo tempo, sem ack, por consumer. */
  RABBITMQ_PREFETCH: z.coerce.number().int().positive().default(10),
  /** Tentativas extras depois da primeira falha, antes da DLQ. */
  RABBITMQ_MAX_RETRIES: z.coerce.number().int().nonnegative().default(5),
  RABBITMQ_RETRY_DELAY_MS: z.coerce.number().int().positive().default(5000),
  /** Só leitura: destinatário do pedido (orders JOIN users). Quem escreve no banco é a api. */
  DATABASE_URL: z.url().default("postgres://app:app@localhost:5432/shop"),
  /** Idempotência por canal (chave notification:{canal}:{messageId}). */
  REDIS_URL: z.url().default("redis://localhost:6379"),
  NOTIFICATION_DEDUP_TTL_SECONDS: z.coerce.number().int().positive().default(7 * 24 * 60 * 60),
  /** SMTP do Mailpit (sem autenticação nem TLS). */
  SMTP_HOST: z.string().min(1).default("localhost"),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  MAIL_FROM: z.string().min(1).default("Shop Clothes <no-reply@shop.local>"),
  /** Servidor do ntfy: a push vai para o tópico phone-{phone}. */
  NTFY_URL: z.url().default("http://localhost:8090"),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
