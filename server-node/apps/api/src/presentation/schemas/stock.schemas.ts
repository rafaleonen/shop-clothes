import { z } from "zod";
import { MAX_PAGE_SIZE } from "@/core/pagination";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { cursorQuerySchema } from "./pagination.schemas";

export const stockSchema = z.object({
  productId: z.uuid(),
  /** Físico no armazém. */
  onHand: z.number().int(),
  /** Separado para pedidos ainda não pagos. */
  reserved: z.number().int(),
  /** O que ainda pode ser vendido: onHand − reserved. */
  available: z.number().int(),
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
export type StockProductParams = z.infer<typeof stockProductParamsSchema>;
export type ListStockQuery = z.infer<typeof listStockQuerySchema>;
export type StockMovementResponse = z.infer<typeof stockMovementSchema>;
export type ListStockMovementsQuery = z.infer<typeof listStockMovementsQuerySchema>;
export type StockAdjustmentBody = z.infer<typeof stockAdjustmentBodySchema>;
