import {
  StockItem,
  type StockItemProps,
  type StockMovement,
} from "@/domain/entities/stock-item.entity";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";
import type { stock, stockMovements } from "../drizzle/schema";

type StockRow = typeof stock.$inferSelect;
type NewStockRow = typeof stock.$inferInsert;
type NewStockMovementRow = typeof stockMovements.$inferInsert;

/**
 * A tabela `stock` não tem id próprio: a PK é `product_id`, e o id do StockItem é o próprio
 * productId. Os movimentos só são escritos (append-only); nenhum caso de uso os lê de volta.
 */
export const StockMapper = {
  toDomain(row: StockRow): StockItem {
    const props: StockItemProps = {
      productId: row.productId,
      onHand: StockLevel.restore(row.onHand),
      reserved: StockLevel.restore(row.reserved),
      version: row.version,
    };
    return StockItem.restore(row.productId, props);
  },

  toPersistence(stockItem: StockItem): NewStockRow {
    return {
      productId: stockItem.productId,
      onHand: stockItem.onHand.value,
      reserved: stockItem.reserved.value,
      version: stockItem.version,
    };
  },

  /** O `id` é identity (GENERATED ALWAYS): o banco gera. */
  toPersistenceMovements(
    movements: readonly StockMovement[],
  ): NewStockMovementRow[] {
    return movements.map((movement) => ({
      productId: movement.productId,
      type: movement.type,
      quantity: movement.quantity,
      orderId: movement.orderId,
      occurredAt: movement.occurredAt.toISOString(),
    }));
  },
};
