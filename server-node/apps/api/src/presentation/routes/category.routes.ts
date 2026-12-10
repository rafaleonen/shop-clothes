import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { CategoryController } from "@/presentation/controllers/category.controller";
import type { AuthenticateHook } from "@/presentation/plugins/authenticate";
import {
  categoryIdParamsSchema,
  categorySchema,
  categorySlugParamsSchema,
  createCategoryBodySchema,
  listCategoriesQuerySchema,
  updateCategoryBodySchema,
} from "@/presentation/schemas/category.schemas";
import {
  errorResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";

export interface CategoryRoutesOptions {
  controller: CategoryController;
  /** Exige um access token da audience `admin` (painel). */
  authenticateAdmin: AuthenticateHook;
}

const tags = ["categories"];
const adminOnly = { security: [{ bearerAuth: [] }] };

/** Leitura pública (a loja navega pelo catálogo); escrita só pelo painel (audience `admin`). */
export const categoryRoutes: FastifyPluginAsyncZod<CategoryRoutesOptions> = async (
  app,
  { controller, authenticateAdmin },
) => {
  app.get(
    "/categories",
    {
      schema: {
        tags,
        summary: "Lista categorias (todas, só as raízes ou as filhas de uma)",
        querystring: listCategoriesQuerySchema,
        response: {
          200: z.array(categorySchema),
          400: validationErrorResponseSchema,
        },
      },
    },
    (request) => controller.list(request.query),
  );

  app.get(
    "/categories/:id",
    {
      schema: {
        tags,
        summary: "Busca uma categoria pelo id",
        params: categoryIdParamsSchema,
        response: {
          200: categorySchema,
          400: validationErrorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findById(request.params, reply),
  );

  app.get(
    "/categories/slug/:slug",
    {
      schema: {
        tags,
        summary: "Busca uma categoria pelo slug",
        params: categorySlugParamsSchema,
        response: {
          200: categorySchema,
          400: validationErrorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.findBySlug(request.params, reply),
  );

  app.post(
    "/categories",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Cria uma categoria (admin)",
        body: createCategoryBodySchema,
        response: {
          201: categorySchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema.describe("Categoria pai não encontrada"),
          409: errorResponseSchema.describe("Slug já em uso"),
          422: errorResponseSchema,
        },
      },
    },
    (request, reply) => controller.create(request.body, reply),
  );

  app.patch(
    "/categories/:id",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Renomeia, troca o slug e/ou move uma categoria (admin)",
        params: categoryIdParamsSchema,
        body: updateCategoryBodySchema,
        response: {
          200: categorySchema,
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema.describe("Slug já em uso"),
          422: errorResponseSchema.describe("Valor inválido ou movimento que criaria ciclo"),
        },
      },
    },
    (request, reply) =>
      controller.update(request.params, request.body, reply),
  );

  app.delete(
    "/categories/:id",
    {
      onRequest: authenticateAdmin,
      schema: {
        ...adminOnly,
        tags,
        summary: "Apaga uma categoria sem subcategorias nem produtos (admin)",
        params: categoryIdParamsSchema,
        response: {
          204: z.null().describe("Apagada"),
          400: validationErrorResponseSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema.describe("Tem subcategorias ou produtos"),
        },
      },
    },
    (request, reply) => controller.delete(request.params, reply),
  );
};
