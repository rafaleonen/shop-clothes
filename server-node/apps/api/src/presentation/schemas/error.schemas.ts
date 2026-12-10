import { z } from "zod";

/** Corpo de erro devolvido pelo error-handler (DomainError, HttpError). */
export const errorResponseSchema = z.object({
  code: z.string(),
  message: z.string(),
  /** Só em InvalidValueError: o VO que rejeitou o valor (ex.: "Slug"). */
  field: z.string().optional(),
});

/** 503 `LOCK_TIMEOUT`: o saldo ficou travado por outra operação além do `lock_timeout`. */
export const lockTimeoutResponseSchema = errorResponseSchema.describe(
  "Recurso ocupado (lock_timeout); nada foi gravado. Repita depois do `Retry-After`.",
);

/** Corpo do 400: entrada fora do schema da rota (ou de um safeParse). */
export const validationErrorResponseSchema = z.object({
  code: z.literal("VALIDATION_ERROR"),
  message: z.string(),
  /** Parte da requisição validada: "body", "params", "querystring"... */
  location: z.string().optional(),
  issues: z.array(z.object({ field: z.string(), message: z.string() })),
});
