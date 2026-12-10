import type { FastifyError } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import type { App } from "@/main/types";
import { LockTimeoutError } from "@/application/errors/lock-timeout.error";
import { DomainError } from "@/core/error";
import { HttpError } from "@/presentation/errors/http-error";
import {
  handleDomainError,
  handleHttpError,
  handleLockTimeoutError,
  handleSchemaValidationError,
} from "@/presentation/errors/error-handler";

export function registerErrors(app: App) {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    // Erro de domínio que escapou (ex.: lançado pelo repositório).
    if (error instanceof DomainError) {
      return handleDomainError(error, reply);
    }

    // Lock que estourou o lock_timeout: capacidade momentânea, não bug. Loga como aviso.
    if (error instanceof LockTimeoutError) {
      request.log.warn({ err: error }, "lock timeout");
      return handleLockTimeoutError(reply);
    }

    // Erro de http que escapou (ex: lançado pela camada http)
    if (error instanceof HttpError) {
      return handleHttpError(error, reply);
    }

    // Params, querystring ou body fora do schema Zod da rota: 400 com as issues por campo.
    if (hasZodFastifySchemaValidationErrors(error)) {
      return handleSchemaValidationError(error, reply);
    }

    // Erro 4xx de plugin ou do próprio Fastify (rate limit, JSON inválido...).
    if (error.statusCode && error.statusCode < 500) {
      return reply.status(error.statusCode).send({
        code: error.code,
        message: error.message,
      });
    }

    // Qualquer outra coisa é bug ou infra: loga completo, responde genérico.
    request.log.error({ err: error }, "error not handled");
    return reply
      .status(500)
      .send({ code: "INTERNAL_ERROR", message: "Internal Error." });
  });
}
