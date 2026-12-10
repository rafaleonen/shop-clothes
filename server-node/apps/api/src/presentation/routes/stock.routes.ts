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
  listStockQuerySchema,
  stockAdjustmentBodySchema,
  stockMovementSchema,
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
