import { z } from "zod";

const delayList = z
  .string()
  .transform((value, ctx) => {
    const parts = value.split(",").map((part) => part.trim()).filter((part) => part !== "");
    const delays = parts.map(Number);
    if (delays.some((delay) => !Number.isInteger(delay) || delay < 0)) {
      ctx.addIssue({ code: "custom", message: "lista de inteiros >= 0 separados por vírgula" });
      return z.NEVER;
    }
    return delays;
  });

const booleanFlag = z.enum(["true", "false"]).transform((value) => value === "true");

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8081),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  LOG_PRETTY: booleanFlag.default(false),
  /** Espera antes de responder qualquer POST (simula a rede/o gateway lento). */
  LATENCY_MS: z.coerce.number().int().min(0).default(0),
  /** Chance (0 a 1) de um POST responder 503, além das regras pelo final do cartão. */
  FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  RETRY_AFTER_SECONDS: z.coerce.number().int().min(0).default(1),
  /** Tempo entre o 202 e o processamento (que dispara o webhook). */
  PROCESSING_DELAY_MS: z.coerce.number().int().min(0).default(2000),
  WEBHOOK_URL: z.url().default("http://localhost:8080/webhooks/payments"),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  /** Atrasos entre as tentativas: N valores = até N + 1 tentativas. Vazio = sem retry. */
  WEBHOOK_RETRY_DELAYS_MS: delayList.default([1000, 5000, 30000]),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
