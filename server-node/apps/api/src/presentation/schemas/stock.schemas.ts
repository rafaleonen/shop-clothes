import { z } from "zod";
import { MAX_PAGE_SIZE } from "@/core/pagination";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { cursorQuerySchema, nameCursorSchema } from "./pagination.schemas";
import { productSchema } from "./product.schemas";

export const stockSchema = z.object({
  productId: z.uuid(),
  /** Físico no armazém. */
  onHand: z.number().int(),
  /** Separado para pedidos ainda não pagos. */
  reserved: z.number().int(),
  /** O que ainda pode ser vendido: onHand − reserved. */
  available: z.number().int(),
});

/** Uma linha da listagem do painel: o saldo com os dados do produto (LEFT JOIN). */
export const stockOverviewSchema = stockSchema.extend({
  product: productSchema
    .pick({ id: true, sku: true, name: true, priceCents: true, imageUrl: true, active: true })
    .nullable()
    .describe("null se o produto não for encontrado (a FK impede; o LEFT JOIN não promete)."),
});

/**
 * `?search=&cursor=&pageSize=`. Chave do cursor: `{ name, id }` (nome do produto, id do produto).
 * `search` vazio ou só espaços = sem filtro.
 */
export const listStockOverviewQuerySchema = cursorQuerySchema(nameCursorSchema).extend({
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .describe("Parte do nome ou do SKU do produto, sem diferenciar maiúsculas."),
});

export const stockProductParamsSchema = z.object({ productId: z.uuid() });

/** `?productIds=a,b,c`: separados por vírgula, até `MAX_PAGE_SIZE` por consulta. */
export const listStockQuerySchema = z.object({
  productIds: z
    .string()
    .transform((raw) => raw.split(",").map((id) => id.trim()).filter((id) => id !== ""))
    .pipe(z.array(z.uuid()).min(1).max(MAX_PAGE_SIZE))
    .describe(`Ids dos produtos separados por vírgula (até ${MAX_PAGE_SIZE}).`),
});

/** O formato da quantidade (inteiro entre 1 e Quantity.MAX) é do VO: 422 com `field`. */
export const stockAdjustmentBodySchema = z.object({
  quantity: z.number().describe("Unidades, inteiro maior que zero."),
});

/**
 * Entrada em lote: até `MAX_PAGE_SIZE` produtos, sem repetir (400). A quantidade segue a regra do
 * ajuste unitário: forma aqui, valor no VO (`Quantity`, 422).
 */
export const stockRestockBatchBodySchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.uuid(),
        quantity: z.number().describe("Unidades, inteiro maior que zero."),
      }),
    )
    .min(1)
    .max(MAX_PAGE_SIZE)
    .refine(
      (items) => new Set(items.map((item) => item.productId)).size === items.length,
      "Produto repetido no lote: some as quantidades numa linha só.",
    )
    .describe(`Um item por produto, até ${MAX_PAGE_SIZE}. Tudo ou nada.`),
});

export const stockMovementSchema = z.object({
  id: z.number().int(),
  type: z.enum(StockMovementEnum).describe("RESERVE, RELEASE e COMMIT vêm de pedidos; ADJUST, do painel."),
  /** Positivo; só ADJUST pode ser negativo (baixa). */
  quantity: z.number().int(),
  /** Pedido que causou o movimento; null nos ajustes. */
  orderId: z.uuid().nullable(),
  occurredAt: z.iso.datetime(),
});

const stockMovementCursorSchema = z.object({
  occurredAt: z.iso.datetime().transform((iso) => new Date(iso)),
  id: z.number().int().positive(),
});

export const listStockMovementsQuerySchema = cursorQuerySchema(stockMovementCursorSchema);

export type StockResponse = z.infer<typeof stockSchema>;
export type StockOverviewResponse = z.infer<typeof stockOverviewSchema>;
export type ListStockOverviewQuery = z.infer<typeof listStockOverviewQuerySchema>;
export type StockProductParams = z.infer<typeof stockProductParamsSchema>;
export type ListStockQuery = z.infer<typeof listStockQuerySchema>;
export type StockMovementResponse = z.infer<typeof stockMovementSchema>;
export type ListStockMovementsQuery = z.infer<typeof listStockMovementsQuerySchema>;
export type StockAdjustmentBody = z.infer<typeof stockAdjustmentBodySchema>;
export type StockRestockBatchBody = z.infer<typeof stockRestockBatchBodySchema>;
