import type { RecordedOrderStatusChange } from "@/application/ports/order-status-history-reader";
import { Order, type OrderProps, type OrderStatusChange } from "@/domain/entities/order.entity";
import { OrderItem } from "@/domain/entities/order-item.entity";
import { OrderStatusEnum, type OrderStatus } from "@/domain/enums/order.enums";
import { CardLast4 } from "@/domain/value-objects/card-last4.vo";
import { Money } from "@/domain/value-objects/money.vo";
import { OrderLines } from "@/domain/value-objects/order-lines.vo";
import { ProductName } from "@/domain/value-objects/product-name.vo";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { Sku } from "@/domain/value-objects/sku.vo";
import type { orderItems, orderStatusHistory, orders } from "../drizzle/schema";

/**
 * O `number` (identity, atribuído pelo banco) não é do agregado: a identidade do pedido é o
 * uuid, e o número só aparece nas leituras (listagem).
 */
type OrderRow = Omit<typeof orders.$inferSelect, "number">;
type NewOrderRow = typeof orders.$inferInsert;
type OrderItemRow = typeof orderItems.$inferSelect;
type NewOrderItemRow = typeof orderItems.$inferInsert;
type OrderStatusHistoryRow = typeof orderStatusHistory.$inferSelect;
type NewOrderStatusHistoryRow = typeof orderStatusHistory.$inferInsert;

/**
 * ENUM `order_status` do Postgres → enum do domínio. Um Record (e não um cast) faz o
 * type-check falhar se alguém adicionar um status na migration e esquecer do domínio.
 */
const STATUS_FROM_ROW: Record<OrderRow["status"], OrderStatus> = {
  PENDING: OrderStatusEnum.Pending,
  PAID: OrderStatusEnum.Paid,
  PAYMENT_FAILED: OrderStatusEnum.PaymentFailed,
  SHIPPED: OrderStatusEnum.Shipped,
  DELIVERED: OrderStatusEnum.Delivered,
  DELIVERY_FAILED: OrderStatusEnum.DeliveryFailed,
  REFUNDED: OrderStatusEnum.Refunded,
};

const toDate = (value: string | null): Date | null =>
  value === null ? null : new Date(value);

const toIso = (value: Date | null): string | null =>
  value === null ? null : value.toISOString();

export const OrderMapper = {
  /** `total_cents` não é lido: o total do domínio é calculado a partir dos itens. */
  toDomain(row: OrderRow, itemRows: readonly OrderItemRow[]): Order {
    const props: OrderProps = {
      userId: row.userId,
      status: STATUS_FROM_ROW[row.status],
      lines: OrderLines.restore(itemRows.map((item) => toDomainItem(item))),
      cardLast4: CardLast4.restore(row.cardLast4),
      paymentReference: row.paymentReference,
      refundReference: row.refundReference,
      failureReason: row.failureReason,
      placedAt: new Date(row.placedAt),
      paidAt: toDate(row.paidAt),
      failedAt: toDate(row.failedAt),
      shippedAt: toDate(row.shippedAt),
      deliveredAt: toDate(row.deliveredAt),
      deliveryFailedAt: toDate(row.deliveryFailedAt),
      refundedAt: toDate(row.refundedAt),
      version: row.version,
    };

    return Order.restore(row.id, props);
  },

  toPersistence(order: Order): NewOrderRow {
    return {
      id: order.id,
      userId: order.userId,
      status: order.status,
      cardLast4: order.cardLast4.value,
      totalCents: order.total.cents, // gravado para listagens e relatórios
      paymentReference: order.paymentReference,
      refundReference: order.refundReference,
      failureReason: order.failureReason,
      placedAt: order.placedAt.toISOString(),
      paidAt: toIso(order.paidAt),
      failedAt: toIso(order.failedAt),
      shippedAt: toIso(order.shippedAt),
      deliveredAt: toIso(order.deliveredAt),
      deliveryFailedAt: toIso(order.deliveryFailedAt),
      refundedAt: toIso(order.refundedAt),
      version: order.version,
    };
  },

  toPersistenceItems(order: Order): NewOrderItemRow[] {
    return order.items.map((item) => ({
      id: item.id,
      orderId: order.id,
      productId: item.productId,
      productName: item.productName.value,
      sku: item.sku.value,
      unitPriceCents: item.unitPrice.cents,
      quantity: item.quantity.value,
    }));
  },

  /** Mudanças de status pendentes (`order.pullStatusChanges()`) → linhas do histórico. */
  toPersistenceStatusChanges(
    orderId: string,
    changes: readonly OrderStatusChange[],
  ): NewOrderStatusHistoryRow[] {
    return changes.map((change) => ({
      orderId,
      status: change.status,
      reason: change.reason,
      occurredAt: change.occurredAt.toISOString(),
    }));
  },

  /** Linha do histórico → registro de leitura (OrderStatusHistoryReader). */
  statusChangeToRecord(row: OrderStatusHistoryRow): RecordedOrderStatusChange {
    return {
      id: row.id,
      status: STATUS_FROM_ROW[row.status],
      reason: row.reason,
      occurredAt: new Date(row.occurredAt),
    };
  },
};

function toDomainItem(row: OrderItemRow): OrderItem {
  return OrderItem.restore(row.id, {
    productId: row.productId,
    productName: ProductName.restore(row.productName),
    sku: Sku.restore(row.sku),
    unitPrice: Money.restore(row.unitPriceCents),
    quantity: Quantity.restore(row.quantity),
  });
}
