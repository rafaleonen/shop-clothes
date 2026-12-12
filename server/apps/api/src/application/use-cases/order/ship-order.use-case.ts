import { left, right, type Either } from "@/core/either";
import type { Order } from "@/domain/entities/order.entity";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import type { OrderRepository } from "@/domain/repositories/order.repository";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
} from "./apply-order-transition";

export interface ShipOrderInput {
  orderId: string;
}

/**
 * `PAID → SHIPPED`: o painel despachou o pedido (`POST /orders/:id/ship`). Publica
 * `order.shipped`, que o delivery ouve para agendar a entrega.
 *
 * Comando do painel, não de mensagem: sem inbox, e a data do envio é o relógio da api (o fato é
 * da api). Idempotente pelo status: chamar de novo num pedido já `SHIPPED` não muda nada nem
 * publica outro evento, e devolve o pedido como está. De qualquer outro status (ainda não pago,
 * recusado, entregue...) → InvalidOrderTransitionError.
 *
 * Devolve o pedido relido depois do commit (com a version e o `shippedAt` gravados).
 */
export class ShipOrder {
  constructor(
    private readonly deps: OrderTransitionDependencies,
    private readonly orders: OrderRepository,
  ) {}

  async execute({ orderId }: ShipOrderInput): Promise<Either<OrderTransitionError, Order>> {
    const result = await applyOrderTransition(
      this.deps,
      { orderId, occurredAt: this.deps.clock.now() },
      OrderStatusEnum.Shipped,
      (order, now) => Promise.resolve(order.ship(now)),
    );
    if (result.isLeft()) return left(result.value);

    const order = await this.orders.findById(orderId);
    // Acabou de ser gravado (ou já estava SHIPPED): só some se alguém o apagar no meio.
    if (!order) return left(new OrderNotFoundError(orderId));
    return right(order);
  }
}
