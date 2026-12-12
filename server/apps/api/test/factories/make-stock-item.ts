import {
  StockItem,
  type StockItemProps,
} from "@/domain/entities/stock-item.entity";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";

/**
 * Estoque já existente (via restore). Padrão: 10 no físico, nada reservado.
 * Lembre da invariante ao sobrescrever: reserved <= onHand.
 */
export function makeStockItem(
  override: Partial<StockItemProps> = {},
  id = "product-1",
): StockItem {
  return StockItem.restore(id, {
    productId: id,
    onHand: StockLevel.restore(10),
    reserved: StockLevel.zero(),
    version: 0,
    ...override,
  });
}
