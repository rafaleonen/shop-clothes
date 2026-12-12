import { Order, type OrderProps } from "@/domain/entities/order.entity";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { cardLast4 } from "@test/helpers/value-objects";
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
    cardLast4: cardLast4("0001"),
    status: OrderStatusEnum.Pending,
    lines: makeOrderLines(),

    paymentReference: null,
    refundReference: null,
    failureReason: null,
    placedAt: new Date("2026-01-01T10:00:00Z"),
    paidAt: null,
    failedAt: null,
    shippedAt: null,
    deliveredAt: null,
    deliveryFailedAt: null,
    refundedAt: null,
    version: 0,
    ...override,
  });
}
