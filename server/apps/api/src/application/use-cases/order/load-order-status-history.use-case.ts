import { left, right, type Either } from "@/core/either";
import type {
  OrderStatusHistoryReader,
  RecordedOrderStatusChange,
} from "@/application/ports/order-status-history-reader";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import type { OrderRepository } from "@/domain/repositories/order.repository";

export interface LoadOrderStatusHistoryInput {
  orderId: string;
  /**
   * Dono esperado (a loja passa o `sub` do token; o painel omite). O pedido de outro usuário
   * responde como inexistente, igual ao LoadOrderById.
   */
  userId?: string;
}

/**
 * A linha do tempo de um pedido: cada status por onde passou, com a hora do fato e o motivo
 * das falhas, em ordem cronológica. Pedido inexistente (ou de outro usuário) →
 * `OrderNotFoundError`, e não uma lista vazia.
 */
export class LoadOrderStatusHistory {
  constructor(
    private readonly orders: OrderRepository,
    private readonly history: OrderStatusHistoryReader,
  ) {}

  async execute({
    orderId,
    userId,
  }: LoadOrderStatusHistoryInput): Promise<Either<OrderNotFoundError, RecordedOrderStatusChange[]>> {
    const order = await this.orders.findById(orderId);
    if (!order || (userId !== undefined && order.userId !== userId)) {
      return left(new OrderNotFoundError(orderId));
    }
    return right(await this.history.findByOrder(orderId));
  }
}
