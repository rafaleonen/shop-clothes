import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { StockResponse } from "@/presentation/schemas/stock.schemas";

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
};
