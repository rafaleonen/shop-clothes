import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { StockController } from "@/presentation/controllers/stock.controller";
import type { AuthenticateHook } from "@/presentation/plugins/authenticate";
import {
  errorResponseSchema,
  lockTimeoutResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import { pageSchema } from "@/presentation/schemas/pagination.schemas";
import {
  listStockMovementsQuerySchema,
  listStockOverviewQuerySchema,
  listStockQuerySchema,
  stockAdjustmentBodySchema,
  stockRestockBatchBodySchema,
  stockMovementSchema,
  stockOverviewSchema,
  stockProductParamsSchema,
  stockSchema,
} from "@/presentation/schemas/stock.schemas";

export interface StockRoutesOptions {
  controller: StockController;
  /** Exige um access token da audience `admin` (painel). */
  authenticateAdmin: AuthenticateHook;
}

const tags = ["stock"];
const adminOnly = { security: [{ bearerAuth: [] }] };

/**
 * Estoque, só pelo painel. Os ajustes são operações com nome de negócio (entrada e baixa), não
 * um "set" do saldo: cada um vira um movimento ADJUST auditável. Reserva, liberação e confirmação
 * acontecem pelo checkout e pela saga, não por aqui.
 */
export const stockRoutes: FastifyPluginAsyncZod<StockRoutesOptions> = async (
  app,
  { controller, authenticateAdmin },
) => {
  const adjustmentResponses = {
    200: stockSchema,
    400: validationErrorResponseSchema,
    401: errorResponseSchema,
    404: errorResponseSchema.describe("Produto sem registro de estoque"),
    409: errorResponseSchema.describe(
      "Conflito de version: só acontece com uma escrita sem lock (bug); tente de novo",
    ),
    422: errorResponseSchema,
    503: lockTimeoutResponseSchema,
  };

  app.get(
    "/stock",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Saldos de vários produtos, na ordem pedida (admin)",
        querystring: listStockQuerySchema,
        response: {
          200: z.array(stockSchema),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
        },
      },
    },
    (request) => controller.list(request.query),
  );

  // Rota estática: o find-my-way a prefere a `/stock/:productId` (que, de todo modo, exige uuid).
  app.get(
    "/stock/overview",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Todos os saldos com o produto, por nome; busca por nome ou SKU (admin)",
        querystring: listStockOverviewQuerySchema,
        response: {
          200: pageSchema(stockOverviewSchema),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
        },
      },
    },
    (request) => controller.overview(request.query),
  );

  app.get(
    "/stock/:productId",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Saldo de um produto: físico, reservado e disponível (admin)",
        params: stockProductParamsSchema,
        response: {
          200: stockSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findByProduct(request.params, reply),
  );

  app.get(
    "/stock/:productId/movements",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Extrato do saldo: movimentos do mais recente para o mais antigo (admin)",
        params: stockProductParamsSchema,
        querystring: listStockMovementsQuerySchema,
        response: {
          200: pageSchema(stockMovementSchema),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Produto sem registro de estoque"),
        },
      },
    },
    (request, reply) => controller.movements(request.params, request.query, reply),
  );

  app.post(
    "/stock/:productId/restock",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Entrada de mercadoria: soma ao físico (admin)",
        params: stockProductParamsSchema,
        body: stockAdjustmentBodySchema,
        response: adjustmentResponses,
      },
    },
    (request, reply) => controller.restock(request.params, request.body, reply),
  );

  app.post(
    "/stock/restock/batch",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary:
          "Entrada de mercadoria em lote, tudo ou nada: soma ao físico de cada produto e devolve os saldos na ordem pedida (admin)",
        body: stockRestockBatchBodySchema,
        response: {
          ...adjustmentResponses,
          200: z.array(stockSchema),
          404: errorResponseSchema.describe("Algum produto sem registro de estoque: nada é gravado"),
          422: errorResponseSchema.describe("Alguma quantidade inválida: nada é gravado"),
        },
      },
    },
    (request, reply) => controller.restockBatch(request.body, reply),
  );

  app.post(
    "/stock/:productId/write-off",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Baixa manual (perda, avaria): só do disponível, nunca do reservado (admin)",
        params: stockProductParamsSchema,
        body: stockAdjustmentBodySchema,
        response: {
          ...adjustmentResponses,
          409: errorResponseSchema.describe(
            "Mais do que o disponível, ou conflito de version (escrita sem lock)",
          ),
        },
      },
    },
    (request, reply) => controller.writeOff(request.params, request.body, reply),
  );
};
