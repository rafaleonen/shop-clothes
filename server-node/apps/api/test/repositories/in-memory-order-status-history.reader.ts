import type {
  OrderStatusHistoryReader,
  RecordedOrderStatusChange,
} from "@/application/ports/order-status-history-reader";
import type { InMemoryOrderRepository } from "./in-memory-order.repository";

/**
 * Lê o histórico gravado pelo `InMemoryOrderRepository`, como a consulta no Postgres:
 * `id` = posição de gravação + 1 (a identity), ordem `occurredAt ASC, id ASC`.
 */
export class InMemoryOrderStatusHistoryReader implements OrderStatusHistoryReader {
  constructor(private readonly orders: InMemoryOrderRepository) {}

  findByOrder(orderId: string): Promise<RecordedOrderStatusChange[]> {
    return Promise.resolve(
      this.orders.history
        .map(({ orderId: owner, ...change }, index) => ({ owner, record: { ...change, id: index + 1 } }))
        .filter(({ owner }) => owner === orderId)
        .map(({ record }) => record)
        .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id - b.id),
    );
  }
}
