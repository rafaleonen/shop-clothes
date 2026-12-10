import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { ProductController } from "@/presentation/controllers/product.controller";
import type { AuthenticateHook } from "@/presentation/plugins/authenticate";
import { pageSchema } from "@/presentation/schemas/pagination.schemas";
import {
  errorResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  catalogProductSchema,
  createProductBodySchema,
  listProductsQuerySchema,
  productIdParamsSchema,
  productSchema,
  productSkuParamsSchema,
  updateProductBodySchema,
} from "@/presentation/schemas/product.schemas";

export interface ProductRoutesOptions {
  controller: ProductController;
  /** Exige um access token da audience `admin` (painel). */
  authenticateAdmin: AuthenticateHook;
}

const tags = ["products"];
const adminOnly = { security: [{ bearerAuth: [] }] };

/**
 * Leitura pública (catálogo); criação e alteração só pelo painel. Sem delete: `active: false`
 * tira de venda e preserva o histórico dos pedidos.
 */
export const productRoutes: FastifyPluginAsyncZod<ProductRoutesOptions> = async (
  app,
  { controller, authenticateAdmin },
) => {
  app.get(
    "/products",
    {
      schema: {
        tags,
        summary: "Catálogo: produtos à venda, ordenados por nome",
        querystring: listProductsQuerySchema,
        response: { 200: pageSchema(catalogProductSchema), 400: validationErrorResponseSchema },
      },
    },
    (request) => controller.list(request.query),
  );

  app.get(
    "/products/:id",
    {
      schema: {
        tags,
        summary: "Busca um produto pelo id (inclusive inativo: `active` diz se está à venda)",
        params: productIdParamsSchema,
        response: {
          200: catalogProductSchema,
          400: validationErrorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findById(request.params, reply),
  );

  app.get(
    "/products/sku/:sku",
    {
      schema: {
        tags,
        summary: "Busca um produto pelo SKU (sem diferenciar maiúsculas)",
        params: productSkuParamsSchema,
        response: { 200: catalogProductSchema, 404: errorResponseSchema },
      },
    },
    (request, reply) => controller.findBySku(request.params, reply),
  );

  app.post(
    "/products",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Cadastra um produto à venda, com estoque zerado (admin)",
        body: createProductBodySchema,
        response: {
          201: productSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Categoria não encontrada"),
          409: errorResponseSchema.describe("SKU já em uso"),
          422: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.create(request.body, reply),
  );

  app.patch(
    "/products/:id",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Altera nome, descrição, preço, categoria e/ou se está à venda (admin)",
        params: productIdParamsSchema,
        body: updateProductBodySchema,
        response: {
          200: productSchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Produto ou categoria não encontrados"),
          422: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.update(request.params, request.body, reply),
  );
};
