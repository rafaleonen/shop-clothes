import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { UserController } from "@/presentation/controllers/user.controller";
import { requireAuth, type AuthenticateHook } from "@/presentation/plugins/authenticate";
import { pageSchema } from "@/presentation/schemas/pagination.schemas";
import {
  errorResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  changePasswordBodySchema,
  listUsersQuerySchema,
  updateUserBodySchema,
  userByEmailQuerySchema,
  userIdParamsSchema,
  userSchema,
} from "@/presentation/schemas/user.schemas";

export interface UserRoutesOptions {
  controller: UserController;
  /** Access token da loja: rotas do próprio usuário (`/users/me`). */
  authenticateStore: AuthenticateHook;
  /** Access token do painel: consulta de usuários. */
  authenticateAdmin: AuthenticateHook;
}

const tags = ["users"];
const bearer = { security: [{ bearerAuth: [] }] };

/**
 * - Cadastro: `POST /sessions/signup` (cria e já abre a sessão da loja).
 * - `/users/me`: o próprio usuário, identificado pelo `sub` do token da loja.
 * - Consultas (`/users`, `/users/:id`, `/users/by-email`): só o painel (audience `admin`).
 *
 * As rotas estáticas (`/users/me`, `/users/by-email`) têm prioridade sobre `/users/:id`.
 */
export const userRoutes: FastifyPluginAsyncZod<UserRoutesOptions> = async (
  app,
  { controller, authenticateStore, authenticateAdmin },
) => {
  app.get(
    "/users/me",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Perfil do usuário logado",
        response: { 200: userSchema, 401: errorResponseSchema, 404: errorResponseSchema },
      },
    },
    (request, reply) => controller.findById(requireAuth(request).sub, reply),
  );

  app.patch(
    "/users/me",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Atualiza nome, e-mail e/ou telefone do usuário logado",
        body: updateUserBodySchema,
        response: {
          200: userSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema.describe("E-mail já em uso"),
          422: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.update(requireAuth(request).sub, request.body, reply),
  );

  app.patch(
    "/users/me/password",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Troca a senha do usuário logado (exige a atual)",
        body: changePasswordBodySchema,
        response: {
          204: z.null().describe("Senha trocada"),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          422: errorResponseSchema.describe("Senha atual errada, nova inválida ou confirmação diferente"),
        },
      },
    },
    (request, reply) =>
      controller.changePassword(requireAuth(request).sub, request.body, reply),
  );

  app.get(
    "/users",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary: "Lista usuários de um papel (admin)",
        querystring: listUsersQuerySchema,
        response: {
          200: pageSchema(userSchema),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
        },
      },
    },
    (request) => controller.list(request.query),
  );

  app.get(
    "/users/by-email",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary: "Busca um usuário pelo e-mail (admin)",
        querystring: userByEmailQuerySchema,
        response: {
          200: userSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findByEmail(request.query, reply),
  );

  app.get(
    "/users/:id",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary: "Busca um usuário pelo id (admin)",
        params: userIdParamsSchema,
        response: {
          200: userSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findById(request.params.id, reply),
  );
};
