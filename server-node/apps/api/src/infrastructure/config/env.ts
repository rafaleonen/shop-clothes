import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  // Lista separada por vírgula; "*" aceita qualquer origem (reflete a da requisição, já que há credenciais).
  CORS_ORIGINS: z.string().default("*"),
  REDIS_URL: z.url().default("redis://localhost:6379"),
  POSTGRES_URL: z.url().default("postgres://app:app@localhost:5432/shop"),
  // Espera máxima por um lock de linha (ex.: o FOR UPDATE do estoque no checkout). Estourou:
  // rollback e 503 com Retry-After. 2 s dá folga para a fila no produto mais vendido sem prender
  // conexões do pool; 0 desliga (espera para sempre, o padrão do Postgres).
  POSTGRES_LOCK_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(2000),
  CART_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 7), // 7 dias sem mexer no carrinho e ele expira
  RABBITMQ_URL: z.url().default("amqp://app:app@localhost:5672"),
  // Mensagens em processamento ao mesmo tempo, por consumer.
  RABBITMQ_PREFETCH: z.coerce.number().int().positive().default(10),
  // Tentativas extras antes da DLQ, e o intervalo entre elas.
  RABBITMQ_MAX_RETRIES: z.coerce.number().int().nonnegative().default(5),
  RABBITMQ_RETRY_DELAY_MS: z.coerce.number().int().positive().default(5000),
  // Serviço payment (contracts/payment.openapi.yaml), chamado pelo worker. Sem resposta dentro do
  // timeout = indisponível: a mensagem volta pelo retry e chama de novo com a mesma idempotency key.
  PAYMENT_URL: z.url().default("http://localhost:8081"),
  PAYMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  // Storage das imagens de produto (S3; no dev, o LocalStack do infra/compose.base.yml).
  // As credenciais padrão só servem para o LocalStack (que aceita qualquer par); fora dele,
  // defina as de verdade (e o endpoint, ex.: https://s3.us-east-1.amazonaws.com).
  S3_ENDPOINT: z.url().default("http://localhost:4566"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("shop-products"),
  S3_ACCESS_KEY_ID: z.string().default("test"),
  S3_SECRET_ACCESS_KEY: z.string().default("test"),
  // Base das URLs públicas gravadas no produto (<base>/<bucket>/<key>): o endereço que o
  // NAVEGADOR alcança, não o da rede do compose (ex.: localhost:4566, não localstack:4566).
  S3_PUBLIC_URL: z.url().default("http://localhost:4566"),
  // Tamanho máximo da imagem de produto. Conferido em stream: passou, o upload é cancelado.
  PRODUCT_IMAGE_MAX_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024), // 5 MiB
  // JWT (HS256): chave em hex, com pelo menos 32 bytes. O padrão só serve para dev local
  // (projeto sem deploy); gere outra com `openssl rand -hex 32`.
  JWT_SECRET: z
    .string()
    .regex(/^[0-9a-f]{64,}$/i, "use pelo menos 32 bytes em hex")
    .default("00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"),
  // `iss` gravado e conferido no access token.
  JWT_ISSUER: z.string().default("shop-clothes-api"),
  // Vida do refresh token (cookie HttpOnly). O access token (JWT) vive 30 min, no JoseTokenGenerator.
  REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 7), // 7 dias
  // Relay do outbox: espera entre lotes quando não há pendentes, e o tamanho de cada lote.
  OUTBOX_RELAY_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  OUTBOX_RELAY_BATCH_SIZE: z.coerce.number().int().positive().default(100),
  // Retenção das tabelas técnicas (rotina PurgeExpiredRecords, a cada RETENTION_PURGE_INTERVAL_MS).
  // A inbox precisa durar mais que a janela de reentrega (retries + reprocessar a DLQ); a
  // idempotency key, o tempo em que um cliente ainda repete a requisição (24 h, como o Stripe).
  RETENTION_PURGE_INTERVAL_MS: z.coerce.number().int().positive().default(60 * 60 * 1000), // 1 h
  RETENTION_PURGE_BATCH_SIZE: z.coerce.number().int().positive().default(1000),
  OUTBOX_RETENTION_HOURS: z.coerce.number().int().positive().default(7 * 24),
  INBOX_RETENTION_HOURS: z.coerce.number().int().positive().default(7 * 24),
  IDEMPOTENCY_KEY_RETENTION_HOURS: z.coerce.number().int().positive().default(24),
});

export type Config = z.infer<typeof envSchema>;

/**
 * Telemetria (OpenTelemetry). Lida à parte, em main/instrumentation.ts, porque o SDK precisa
 * subir ANTES de qualquer outro módulo (e, portanto, antes do loadConfig do server.ts).
 *
 * Só o que o código usa diretamente. O resto segue as variáveis padrão do OpenTelemetry, lidas
 * pelo próprio SDK: OTEL_EXPORTER_OTLP_ENDPOINT (padrão http://localhost:4318, o otel-lgtm),
 * OTEL_TRACES_SAMPLER, OTEL_RESOURCE_ATTRIBUTES, OTEL_LOG_LEVEL...
 */
const telemetryEnvSchema = z.object({
  NODE_ENV: envSchema.shape.NODE_ENV,
  // "true" desliga tudo (ex.: rodar sem o otel-lgtm de pé). É a variável padrão do OTel.
  OTEL_SDK_DISABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  // De quanto em quanto tempo as métricas são enviadas. O padrão do OTel (60 s) é lento para estudo.
  OTEL_METRIC_EXPORT_INTERVAL: z.coerce.number().int().positive().default(15_000),
});

export type TelemetryConfig = z.infer<typeof telemetryEnvSchema>;

export function loadTelemetryConfig(
  env: NodeJS.ProcessEnv = process.env,
): TelemetryConfig {
  const parsed = telemetryEnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(
      `Variáveis de telemetria inválidas: ${JSON.stringify(parsed.error.issues)}`,
    );
  }
  return parsed.data;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(
      `Variáveis de ambiente inválidas: ${JSON.stringify(parsed.error.issues)}`,
    );
  }
  return parsed.data;
}
