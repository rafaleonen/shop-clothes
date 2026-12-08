import type { FastifyReply } from "fastify";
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

export function handleHttpError(error: HttpError, reply: FastifyReply) {
  return reply
    .status(error.statusCode)
    .send({ code: error.code, message: error.message });
}

export function handleZodValidationError(
  zodError: ZodError,
  reply: FastifyReply,
) {
  return reply.status(400).send({
    code: "VALIDATION_ERROR",
    message: "Dados inválidos.",
    issues: zodError.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  });
}
