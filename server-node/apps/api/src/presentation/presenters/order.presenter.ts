import type { RecordedOrderStatusChange } from "@/application/ports/order-status-history-reader";
import type { Order } from "@/domain/entities/order.entity";
import type { OrderListItem } from "@/domain/repositories/order.repository";
import type {
  OrderListItemResponse,
  OrderResponse,
  OrderStatusChangeResponse,
} from "@/presentation/schemas/order.schemas";

const iso = (date: Date | null) => date?.toISOString() ?? null;

/** Entidade → JSON da API. Dinheiro em centavos; o `version` (lock otimista) não sai. */
export const OrderPresenter = {
  toHttp(order: Order): OrderResponse {
    return {
      id: order.id,
      userId: order.userId,
      status: order.status,
      items: order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.sku.value,
        productName: item.productName.value,
        unitPriceCents: item.unitPrice.cents,
        quantity: item.quantity.value,
        subtotalCents: item.subtotal.cents,
      })),
      totalCents: order.total.cents,
      cardLast4: order.cardLast4.value,
      paymentReference: order.paymentReference,
      refundReference: order.refundReference,
      failureReason: order.failureReason,
      placedAt: order.placedAt.toISOString(),
      paidAt: iso(order.paidAt),
      failedAt: iso(order.failedAt),
      shippedAt: iso(order.shippedAt),
      deliveredAt: iso(order.deliveredAt),
      deliveryFailedAt: iso(order.deliveryFailedAt),
      refundedAt: iso(order.refundedAt),
    };
  },

  /** Item das listagens: o pedido, o número e o cliente (ou `null`). */
  toListHttp({ order, number, user }: OrderListItem): OrderListItemResponse {
    return {
      ...OrderPresenter.toHttp(order),
      number,
      user: user === null ? null : { ...user },
    };
  },

  /** Uma linha do histórico. O `id` (identity da tabela) não sai. */
  statusChangeToHttp(change: RecordedOrderStatusChange): OrderStatusChangeResponse {
    return {
      status: change.status,
      reason: change.reason,
      occurredAt: change.occurredAt.toISOString(),
    };
  },
};
