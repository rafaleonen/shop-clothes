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
  /** URL pública da imagem; `null` = produto sem imagem. */
  imageUrl: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/**
 * Produto no catálogo público (os `GET`): o produto mais a disponibilidade. Só "tem ou não tem";
 * as quantidades ficam no `GET /stock` do painel. Criar e alterar respondem `productSchema`.
 */
export const catalogProductSchema = productSchema.extend({
  inStock: z
    .boolean()
    .describe("À venda e com saldo disponível (físico − reservado). Foto do momento: a garantia é a reserva no checkout."),
});

/** A categoria do produto na listagem (LEFT JOIN): `null` se não for encontrada. */
export const productCategorySummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
});

/** O saldo do produto na listagem com `loadStock=true` (LEFT JOIN em `stock`). */
export const productStockSummarySchema = z.object({
  onHand: z.number().int().describe("Físico: unidades no armazém."),
  reserved: z.number().int().describe("Reservado por pedidos ainda não pagos."),
  available: z.number().int().describe("Físico − reservado."),
});

/**
 * Um item do `GET /products`: o produto do catálogo (sempre com `inStock`, público), a
 * categoria e, só com `loadStock=true` (token admin), as quantidades em `stock`.
 */
export const catalogProductListItemSchema = catalogProductSchema.extend({
  stock: productStockSummarySchema
    .nullable()
    .optional()
    .describe(
      "Só com loadStock=true (token admin). null = o produto não tem registro de estoque.",
    ),
  category: productCategorySummarySchema
    .nullable()
    .describe("null se a categoria não for encontrada (a FK impede; o LEFT JOIN não promete)."),
});

export const productIdParamsSchema = z.object({ id: z.uuid() });

export const productSkuParamsSchema = z.object({ sku: z.string() });

export const listProductsQuerySchema = cursorQuerySchema(nameCursorSchema).extend({
  categoryId: z.uuid().optional().describe("Só os produtos desta categoria."),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .describe(
      "Busca textual no nome do produto ou da categoria: cada palavra é o começo de uma palavra (\"cami bran\" encontra \"Camiseta Branca\"), com radical em português e sem diferenciar maiúsculas.",
    ),
  loadStock: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional()
    .describe(
      "true: cada item traz também stock (físico, reservado, disponível). Exige o token admin (sem ele → 401). Padrão: false, só o inStock (público).",
    ),
});

export const createProductBodySchema = z.object({
  categoryId: z.uuid(),
  sku: z.string().describe("3 a 32 caracteres: letras, números e hífen. Vira maiúsculas."),
  name: z.string(),
  description: z.string().optional(),
  priceCents: z.number().describe("Inteiro, em centavos."),
  imageUrl: z
    .string()
    .optional()
    .describe("URL http(s) de uma imagem já hospedada. Sem ela, o produto nasce sem imagem."),
});

export const updateProductBodySchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  priceCents: z.number().optional(),
  categoryId: z.uuid().optional(),
  active: z.boolean().optional().describe("false tira de venda (não há delete)."),
  imageUrl: z
    .string()
    .nullable()
    .optional()
    .describe("URL http(s) de uma imagem já hospedada; null remove. Para enviar o arquivo: POST /products/{id}/image."),
});

/** Imagem enviada antes do cadastro (`POST /product/images`): a `url` vai no `imageUrl`. */
export const uploadedImageSchema = z.object({
  key: z.string().describe("Caminho do objeto no bucket (products/<uuid>.<ext>)."),
  url: z.string().describe("URL pública: envie no imageUrl do POST /products ou do PATCH /products/{id}."),
});

export type ProductResponse = z.infer<typeof productSchema>;
export type CatalogProductResponse = z.infer<typeof catalogProductSchema>;
export type CatalogProductListItemResponse = z.infer<typeof catalogProductListItemSchema>;
export type ProductIdParams = z.infer<typeof productIdParamsSchema>;
export type ProductSkuParams = z.infer<typeof productSkuParamsSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type CreateProductBody = z.infer<typeof createProductBodySchema>;
export type UpdateProductBody = z.infer<typeof updateProductBodySchema>;
