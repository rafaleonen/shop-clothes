import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { CartController } from "@/presentation/controllers/cart.controller";
import { requireAuth, type AuthenticateHook } from "@/presentation/plugins/authenticate";
import {
  errorResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  addCartItemBodySchema,
  cartItemParamsSchema,
  cartSchema,
  changeCartItemBodySchema,
} from "@/presentation/schemas/cart.schemas";

export interface CartRoutesOptions {
  controller: CartController;
  /** Access token da loja: cada usuário só vê e altera o próprio carrinho. */
  authenticateStore: AuthenticateHook;
}

const tags = ["cart"];
const bearer = { security: [{ bearerAuth: [] }] };

/** O carrinho do usuário logado (Redis). O checkout é `POST /orders`. */
export const cartRoutes: FastifyPluginAsyncZod<CartRoutesOptions> = async (
  app,
  { controller, authenticateStore },
) => {
  app.get(
    "/cart",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "O carrinho do usuário logado (vazio se ainda não existe)",
        response: { 200: cartSchema, 401: errorResponseSchema },
      },
    },
    (request) => controller.load(requireAuth(request).sub),
  );

  app.post(
    "/cart/items",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Adiciona um produto ou soma à quantidade que já está no carrinho",
        body: addCartItemBodySchema,
        response: {
          200: cartSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Produto não encontrado"),
          409: errorResponseSchema.describe("Produto fora de venda"),
          422: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.add(requireAuth(request).sub, request.body, reply),
  );

  app.patch(
    "/cart/items/:productId",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Troca a quantidade de um produto do carrinho",
        params: cartItemParamsSchema,
        body: changeCartItemBodySchema,
        response: {
          200: cartSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Produto não está no carrinho"),
          422: errorResponseSchema,
        },
      },
    },
    (request, reply) =>
      controller.changeQuantity(requireAuth(request).sub, request.params, request.body, reply),
  );

  app.delete(
    "/cart/items/:productId",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Tira um produto do carrinho (idempotente)",
        params: cartItemParamsSchema,
        response: { 200: cartSchema, 400: validationErrorResponseSchema, 401: errorResponseSchema },
      },
    },
    (request) => controller.remove(requireAuth(request).sub, request.params),
  );

  app.delete(
    "/cart",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Esvazia o carrinho (idempotente)",
        response: { 204: z.null().describe("Carrinho vazio"), 401: errorResponseSchema },
      },
    },
    (request, reply) => controller.clear(requireAuth(request).sub, reply),
  );
};
