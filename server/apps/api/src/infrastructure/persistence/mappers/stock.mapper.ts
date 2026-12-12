import {
  StockItem,
  type StockItemProps,
  type StockMovement,
} from "@/domain/entities/stock-item.entity";
import type { RecordedStockMovement } from "@/application/ports/stock-movement-reader";
import {
  StockMovementEnum,
  type StockMovementType,
} from "@/domain/enums/stock.enums";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";
import type { stock, stockMovements } from "../drizzle/schema";

type StockRow = typeof stock.$inferSelect;
type NewStockRow = typeof stock.$inferInsert;
type NewStockMovementRow = typeof stockMovements.$inferInsert;
type StockMovementRow = typeof stockMovements.$inferSelect;

/**
 * ENUM `stock_movement_type` do Postgres → enum do domínio. Um Record (e não um cast) faz o
 * type-check falhar se alguém adicionar um tipo na migration e esquecer do domínio.
 */
const MOVEMENT_TYPE_FROM_ROW: Record<StockMovementRow["type"], StockMovementType> = {
  RESERVE: StockMovementEnum.Reserve,
  RELEASE: StockMovementEnum.Release,
  COMMIT: StockMovementEnum.Commit,
  ADJUST: StockMovementEnum.Adjust,
};

/**
 * A tabela `stock` não tem id próprio: a PK é `product_id`, e o id do StockItem é o próprio
 * productId. Os movimentos são append-only: o agregado só os escreve; a leitura (o extrato do
 * painel) é do `StockMovementReader`, com `movementToRecord`.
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

  movementToRecord(row: StockMovementRow): RecordedStockMovement {
    return {
      id: row.id,
      productId: row.productId,
      type: MOVEMENT_TYPE_FROM_ROW[row.type],
      quantity: row.quantity,
      orderId: row.orderId,
      occurredAt: new Date(row.occurredAt), // a coluna vem como texto (mode "string")
    };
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
