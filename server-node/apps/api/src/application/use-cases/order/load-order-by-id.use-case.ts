import { left, right, type Either } from "@/core/either";
import type { Order } from "@/domain/entities/order.entity";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import type { OrderRepository } from "@/domain/repositories/order.repository";

export interface LoadOrderByIdInput {
  orderId: string;
  /**
   * Dono esperado (a loja passa o `sub` do token; o painel omite). O pedido de outro usuário
   * responde como inexistente: 404, sem revelar que o id existe.
   */
  userId?: string;
}

export class LoadOrderById {
  constructor(private readonly orders: OrderRepository) {}

  async execute({
    orderId,
    userId,
  }: LoadOrderByIdInput): Promise<Either<OrderNotFoundError, Order>> {
    const order = await this.orders.findById(orderId);
    if (!order || (userId !== undefined && order.userId !== userId)) {
      return left(new OrderNotFoundError(orderId));
    }
    return right(order);
  }
}
