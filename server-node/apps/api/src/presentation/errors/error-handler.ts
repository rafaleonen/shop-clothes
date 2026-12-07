import type { FastifyReply } from "fastify";
import type { ZodError } from "zod";
import type { DomainError } from "@/core/error";
import { InvalidArgumentError } from "@/domain/errors/shared.errors";
import type { HttpError } from "./http-error";

const STATUS_BY_CODE: Record<string, number> = {
  INVALID_ARGUMENT: 400,
  INVALID_CREDENTIALS: 401,
  INVALID_REFRESH_TOKEN: 401,
  INVALID_SOCIAL_TOKEN: 401,
  INVALID_SOCIAL_CREDENTIALS: 401,
  ACCOUNT_INACTIVE: 403,
  NOT_FOUND: 404,
  SOCIAL_IDENTITY_ALREADY_LINKED: 409,
  EMAIL_ALREADY_IN_USE: 409,
  CPF_ALREADY_IN_USE: 409,
};

export function handleDomainError(error: DomainError, reply: FastifyReply) {
  const status = STATUS_BY_CODE[error.code] ?? 400;

  return reply.status(status).send({
    code: error.code,
    message: error.message,
    ...(error instanceof InvalidArgumentError && error.field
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
  zodError: ZodError<unknown>,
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
