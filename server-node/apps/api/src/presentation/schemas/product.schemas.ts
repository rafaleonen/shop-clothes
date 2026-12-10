import { z } from "zod";
import { cursorQuerySchema, nameCursorSchema } from "./pagination.schemas";

/**
 * Regras dos valores (formato do SKU, nome vazio, preço negativo ou fracionado) são dos VOs:
 * 422 com `field`. Aqui só a forma (400); `priceCents` é `number` (e não `int`) para o centavo
 * fracionado chegar ao Money e voltar como 422 com `field: "Money"`, igual nas três stacks.
 */
export const productSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid(),
  sku: z.string(),
  name: z.string(),
  description: z.string(),
  /** Preço atual em centavos (inteiro). */
  priceCents: z.number().int(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const productIdParamsSchema = z.object({ id: z.uuid() });

export const productSkuParamsSchema = z.object({ sku: z.string() });

export const listProductsQuerySchema = cursorQuerySchema(nameCursorSchema).extend({
  categoryId: z.uuid().optional().describe("Só os produtos desta categoria."),
});

export const createProductBodySchema = z.object({
  categoryId: z.uuid(),
  sku: z.string().describe("3 a 32 caracteres: letras, números e hífen. Vira maiúsculas."),
  name: z.string(),
  description: z.string().optional(),
  priceCents: z.number().describe("Inteiro, em centavos."),
});

export const updateProductBodySchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  priceCents: z.number().optional(),
  categoryId: z.uuid().optional(),
  active: z.boolean().optional().describe("false tira de venda (não há delete)."),
});

export type ProductResponse = z.infer<typeof productSchema>;
export type ProductIdParams = z.infer<typeof productIdParamsSchema>;
export type ProductSkuParams = z.infer<typeof productSkuParamsSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type CreateProductBody = z.infer<typeof createProductBodySchema>;
export type UpdateProductBody = z.infer<typeof updateProductBodySchema>;
