import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { RecordedStockMovement } from "@/application/ports/stock-movement-reader";
import type {
  StockMovementResponse,
  StockResponse,
} from "@/presentation/schemas/stock.schemas";

/** Entidade → JSON. O `version` (lock otimista) não sai. */
export const StockPresenter = {
  toHttp(item: StockItem): StockResponse {
    return {
      productId: item.productId,
      onHand: item.onHand.value,
      reserved: item.reserved.value,
      available: item.available.value,
    };
  },

  movementToHttp(movement: RecordedStockMovement): StockMovementResponse {
    return {
      id: movement.id,
      type: movement.type,
      quantity: movement.quantity,
      orderId: movement.orderId,
      occurredAt: movement.occurredAt.toISOString(),
    };
  },
};
