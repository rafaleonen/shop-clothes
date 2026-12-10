import type { FastifyReply, FastifySchemaValidationError } from "fastify";
import type { ZodError } from "zod";
import type { DomainError } from "@/core/error";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import type { HttpError } from "./http-error";

const STATUS_BY_DOMAIN_ERROR_KIND: Record<string, number> = {
  unauthorized: 401,
  not_found: 404,
  conflict: 409,
  validation: 422,
  invariant: 422,
};

export function handleDomainError(error: DomainError, reply: FastifyReply) {
  const status = STATUS_BY_DOMAIN_ERROR_KIND[error.kind] ?? 400;

  return reply.status(status).send({
    code: error.code,
    message: error.message,
    ...(error instanceof InvalidValueError && error.field
      ? { field: error.field }
      : {}),
  });
}

/** Segundos sugeridos ao cliente para repetir depois de um `LockTimeoutError`. */
export const LOCK_TIMEOUT_RETRY_AFTER_SECONDS = 1;

/**
 * 503 + `Retry-After`: a transação desistiu de esperar um lock (nada foi gravado). Repetir é
 * seguro; no checkout, com a mesma `Idempotency-Key`, não cria pedido em dobro.
 */
export function handleLockTimeoutError(reply: FastifyReply) {
  return reply
    .status(503)
    .header("retry-after", String(LOCK_TIMEOUT_RETRY_AFTER_SECONDS))
    .send({
      code: "LOCK_TIMEOUT",
      message: "Recurso ocupado por outra operação. Tente de novo em instantes.",
    });
}

export function handleHttpError(error: HttpError, reply: FastifyReply) {
  return reply
    .status(error.statusCode)
    .send({ code: error.code, message: error.message });
}

export interface ValidationIssue {
  /** Caminho do campo dentro da parte validada (ex.: "parentId", "items.0.quantity"). */
  field: string;
  message: string;
}

/** Resposta 400 única para entrada inválida, venha de onde vier a validação. */
function sendValidationError(
  reply: FastifyReply,
  issues: ValidationIssue[],
  location?: string,
) {
  return reply.status(400).send({
    code: "VALIDATION_ERROR",
    message: "Dados inválidos.",
    ...(location ? { location } : {}),
    issues,
  });
}

/** Para um `safeParse` feito à mão (fora do schema da rota). */
export function handleZodValidationError(
  zodError: ZodError,
  reply: FastifyReply,
) {
  return sendValidationError(
    reply,
    zodError.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  );
}

/**
 * Para a validação do schema da rota (params, querystring, body, headers), feita pelo
 * `validatorCompiler` do fastify-type-provider-zod antes do handler. O Fastify lança um erro
 * 400 com as issues em `validation` (path no formato JSON Pointer: "/parentId") e a parte
 * validada em `validationContext`.
 */
export function handleSchemaValidationError(
  error: { validation: FastifySchemaValidationError[]; validationContext?: string },
  reply: FastifyReply,
) {
  return sendValidationError(
    reply,
    error.validation.map((issue) => ({
      field: issue.instancePath.replace(/^\//, "").replaceAll("/", "."),
      message: issue.message ?? "inválido",
    })),
    error.validationContext,
  );
}
