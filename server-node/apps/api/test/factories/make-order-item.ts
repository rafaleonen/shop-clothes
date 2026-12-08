import {
  OrderItem,
  type OrderItemProps,
} from "@/domain/entities/order-item.entity";
import {
  money,
  productName,
  quantity,
  sku,
} from "@test/helpers/value-objects";

/**
 * Item de pedido já existente (via restore). Sobrescreva só o que o teste precisa.
 * Padrão: 2 × R$ 49,90 = R$ 99,80.
 */
export function makeOrderItem(
  override: Partial<OrderItemProps> = {},
  id = "order-item-1",
): OrderItem {
  return OrderItem.restore(id, {
    productId: "product-1",
    productName: productName("Camiseta Básica"),
    sku: sku("CAM-001"),
    unitPrice: money(4990),
    quantity: quantity(2),
    ...override,
  });
}
