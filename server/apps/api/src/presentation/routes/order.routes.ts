import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { OrderController } from "@/presentation/controllers/order.controller";
import { requireAuth, type AuthenticateHook } from "@/presentation/plugins/authenticate";
import { pageSchema } from "@/presentation/schemas/pagination.schemas";
import {
  errorResponseSchema,
  lockTimeoutResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  listMyOrdersQuerySchema,
  listOrdersQuerySchema,
  orderIdParamsSchema,
  orderListItemSchema,
  orderSchema,
  orderStatusHistorySchema,
  placeOrderBodySchema,
  placeOrderHeadersSchema,
} from "@/presentation/schemas/order.schemas";

export interface OrderRoutesOptions {
  controller: OrderController;
  /** Access token da loja: checkout e os pedidos do próprio usuário (`/orders/me`). */
  authenticateStore: AuthenticateHook;
  /** Access token do painel: todos os pedidos. */
  authenticateAdmin: AuthenticateHook;
}

const tags = ["orders"];
const bearer = { security: [{ bearerAuth: [] }] };

/**
 * Mesmo desenho de `/users`:
 * - loja: `POST /orders` (checkout do carrinho), `GET /orders/me`, `GET /orders/me/:id`,
 *   `GET /orders/me/:id/history`;
 * - painel: `GET /orders`, `GET /orders/:id`, `GET /orders/:id/history`.
 *
 * O status muda pelos eventos (workers, delivery), não por estas rotas.
 * `/orders/me` (estática) tem prioridade sobre `/orders/:id`.
 */
export const orderRoutes: FastifyPluginAsyncZod<OrderRoutesOptions> = async (
  app,
  { controller, authenticateStore, authenticateAdmin },
) => {
  app.post(
    "/orders",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Checkout: o carrinho vira um pedido pendente e o estoque é reservado",
        headers: placeOrderHeadersSchema,
        body: placeOrderBodySchema,
        response: {
          201: orderSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Produto do carrinho não existe mais"),
          409: errorResponseSchema.describe("Produto fora de venda ou sem estoque"),
          422: errorResponseSchema.describe(
            "Carrinho vazio, cartão inválido ou Idempotency-Key reusada com outro cartão",
          ),
          503: lockTimeoutResponseSchema,
        },
      },
    },
    (request, reply) =>
      controller.place(requireAuth(request).sub, request.body, request.headers, reply),
  );

  app.get(
    "/orders/me",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Pedidos do usuário logado, do mais recente para o mais antigo; busca por número",
        querystring: listMyOrdersQuerySchema,
        response: {
          200: pageSchema(orderListItemSchema),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
        },
      },
    },
    (request) => controller.listMine(requireAuth(request).sub, request.query),
  );

  app.get(
    "/orders/me/:id",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Um pedido do usuário logado (o de outro usuário responde 404)",
        params: orderIdParamsSchema,
        response: {
          200: orderSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findMine(requireAuth(request).sub, request.params, reply),
  );

  app.get(
    "/orders/me/:id/history",
    {
      onRequest: authenticateStore,
      schema: {
        ...bearer,
        tags,
        summary: "Linha do tempo de um pedido do usuário logado (o de outro usuário responde 404)",
        params: orderIdParamsSchema,
        response: {
          200: orderStatusHistorySchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findMyHistory(requireAuth(request).sub, request.params, reply),
  );

  app.get(
    "/orders",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary: "Todos os pedidos, com o cliente, filtráveis por cliente e status; busca por número ou nome do cliente (admin)",
        querystring: listOrdersQuerySchema,
        response: {
          200: pageSchema(orderListItemSchema),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
        },
      },
    },
    (request) => controller.list(request.query),
  );

  app.get(
    "/orders/:id",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary: "Busca qualquer pedido pelo id (admin)",
        params: orderIdParamsSchema,
        response: {
          200: orderSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findById(request.params, reply),
  );

  app.get(
    "/orders/:id/history",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary: "Linha do tempo de qualquer pedido (admin)",
        params: orderIdParamsSchema,
        response: {
          200: orderStatusHistorySchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findHistory(request.params, reply),
  );

  app.post(
    "/orders/:id/ship",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...bearer,
        tags,
        summary:
          "Despacha um pedido pago: PAID → SHIPPED e publica order.shipped, que inicia a entrega (admin). Repetir num pedido já despachado não muda nada",
        params: orderIdParamsSchema,
        response: {
          200: orderSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema.describe(
            "O pedido não está pago (invalid_order_transition) ou foi alterado ao mesmo tempo (order_version_conflict); confira e tente de novo",
          ),
          503: lockTimeoutResponseSchema,
        },
      },
    },
    (request, reply) => controller.ship(request.params, reply),
  );
};
