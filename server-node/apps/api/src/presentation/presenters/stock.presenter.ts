import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { RecordedStockMovement } from "@/application/ports/stock-movement-reader";
import type { StockOverviewItem } from "@/application/ports/stock-overview-reader";
import type {
  StockMovementResponse,
  StockOverviewResponse,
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

  /** Linha da listagem do painel: o saldo com o produto (ou `null`). */
  overviewToHttp(item: StockOverviewItem): StockOverviewResponse {
    return {
      productId: item.productId,
      onHand: item.onHand,
      reserved: item.reserved,
      available: item.available,
      product: item.product === null ? null : { ...item.product },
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
