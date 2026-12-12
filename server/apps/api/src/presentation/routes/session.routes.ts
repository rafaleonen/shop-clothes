import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { SessionController } from "@/presentation/controllers/session.controller";
import {
  errorResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  audienceParamsSchema,
  loginBodySchema,
  sessionResponseSchema,
  signupBodySchema,
} from "@/presentation/schemas/session.schemas";

export interface SessionRoutesOptions {
  controller: SessionController;
}

const tags = ["sessions"];

/**
 * Login, cadastro, refresh e logout. Nenhuma rota exige access token: quem autentica refresh e
 * logout é o cookie HttpOnly da audience.
 *
 * `/sessions/signup` (estática) tem prioridade sobre `/sessions/:audience`.
 */
export const sessionRoutes: FastifyPluginAsyncZod<SessionRoutesOptions> = async (
  app,
  { controller },
) => {
  app.post(
    "/sessions/signup",
    {
      schema: {
        tags,
        summary: "Cadastro de cliente, já logado na loja (grava o cookie da loja)",
        body: signupBodySchema,
        response: {
          201: sessionResponseSchema,
          400: validationErrorResponseSchema,
          409: errorResponseSchema.describe("E-mail já em uso"),
          422: errorResponseSchema.describe("Valor inválido ou confirmação diferente"),
        },
      },
    },
    (request, reply) => controller.signup(request.body, reply),
  );

  app.post(
    "/sessions/:audience",
    {
      schema: {
        tags,
        summary: "Login (painel só para ADMIN); grava o refresh token no cookie da audience",
        params: audienceParamsSchema,
        body: loginBodySchema,
        response: {
          200: sessionResponseSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema.describe("E-mail ou senha inválidos"),
        },
      },
    },
    (request, reply) => controller.login(request.params.audience, request.body, reply),
  );

  app.post(
    "/sessions/:audience/refresh",
    {
      schema: {
        tags,
        summary: "Troca o refresh token do cookie por um novo e emite outro access token",
        params: audienceParamsSchema,
        response: {
          200: sessionResponseSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema.describe("Sem sessão, expirada ou reusada: faça login"),
        },
      },
    },
    (request, reply) => controller.refresh(request.params.audience, request, reply),
  );

  app.delete(
    "/sessions/:audience",
    {
      schema: {
        tags,
        summary: "Logout: revoga a sessão do cookie e o apaga (sempre 204)",
        params: audienceParamsSchema,
        response: {
          204: z.null().describe("Sessão encerrada"),
          400: validationErrorResponseSchema,
        },
      },
    },
    (request, reply) => controller.logout(request.params.audience, request, reply),
  );
};
