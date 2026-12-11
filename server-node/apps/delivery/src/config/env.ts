import { z } from "zod";

const booleanFlag = z.enum(["true", "false"]).transform((value) => value === "true");

const envSchema = z
  .object({
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    LOG_PRETTY: booleanFlag.default(false),
    RABBITMQ_URL: z.url().default("amqp://app:app@localhost:5672"),
    /** Mensagens entregues ao mesmo tempo, sem ack, por consumer. */
    RABBITMQ_PREFETCH: z.coerce.number().int().positive().default(10),
    /** Tentativas extras depois da primeira falha, antes da DLQ. */
    RABBITMQ_MAX_RETRIES: z.coerce.number().int().nonnegative().default(5),
    RABBITMQ_RETRY_DELAY_MS: z.coerce.number().int().positive().default(5000),
    /** Espera entre o order.shipped (o painel despachou) e o delivered: sorteada entre MIN e MAX, em degraus de STEP. */
    DELIVERY_MIN_DELAY_MS: z.coerce.number().int().min(1000).default(180_000),
    DELIVERY_MAX_DELAY_MS: z.coerce.number().int().min(1000).default(300_000),
    DELIVERY_DELAY_STEP_MS: z.coerce.number().int().min(1000).default(30_000),
  })
  .refine((env) => env.DELIVERY_MIN_DELAY_MS <= env.DELIVERY_MAX_DELAY_MS, {
    error: "DELIVERY_MIN_DELAY_MS não pode ser maior que DELIVERY_MAX_DELAY_MS",
    path: ["DELIVERY_MIN_DELAY_MS"],
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
