import { z } from "zod";

/**
 * Ids são uuid: validar aqui devolve 400 para um id malformado, em vez de o Postgres
 * rejeitar o cast (`invalid input syntax for type uuid`) e a requisição virar 500.
 */
const categoryId = z.uuid();

/** Formato e tamanho do nome/slug são regras dos VOs (CategoryName, Slug): erro 422 com `field`. */
export const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  parentId: z.uuid().nullable(),
});

export const categoryIdParamsSchema = z.object({ id: categoryId });

export const categorySlugParamsSchema = z.object({ slug: z.string() });

export const listCategoriesQuerySchema = z.object({
  parentId: z
    .union([z.literal("root"), categoryId])
    .optional()
    .describe(
      'Ausente: todas. "root": só as raízes. Um id: as filhas diretas dessa categoria.',
    ),
});

export const createCategoryBodySchema = z.object({
  name: z.string(),
  slug: z
    .string()
    .optional()
    .describe("Opcional: sem ele, é gerado a partir do nome."),
  parentId: categoryId.nullable().optional().describe("null/ausente: raiz."),
});

export const updateCategoryBodySchema = z.object({
  name: z.string().optional(),
  slug: z.string().optional(),
  parentId: categoryId.nullable().optional().describe("null: mover para a raiz."),
});

export type CategoryResponse = z.infer<typeof categorySchema>;
export type CategoryIdParams = z.infer<typeof categoryIdParamsSchema>;
export type CategorySlugParams = z.infer<typeof categorySlugParamsSchema>;
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;
export type CreateCategoryBody = z.infer<typeof createCategoryBodySchema>;
export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;
