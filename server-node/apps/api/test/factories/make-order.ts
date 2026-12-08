import { Order, type OrderProps } from "@/domain/entities/order.entity";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrderLines } from "./make-order-lines";

/**
 * Pedido já existente (via restore: sem eventos), por padrão pendente.
 * Use `status` e as datas para colocá-lo em qualquer ponto do ciclo de vida.
 * Para testar a criação em si, use Order.place direto.
 */
export function makeOrder(
  override: Partial<OrderProps> = {},
  id = "order-1",
): Order {
  return Order.restore(id, {
    userId: "user-1",
    status: OrderStatusEnum.Pending,
    lines: makeOrderLines(),
    paymentReference: null,
    failureReason: null,
    placedAt: new Date("2026-01-01T10:00:00Z"),
    paidAt: null,
    failedAt: null,
    shippedAt: null,
    deliveredAt: null,
    version: 0,
    ...override,
  });
}
