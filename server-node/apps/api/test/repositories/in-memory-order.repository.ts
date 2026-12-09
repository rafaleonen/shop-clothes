import { left, right, type Either } from "@/core/either";
import { Order } from "@/domain/entities/order.entity";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import type { OrderRepository } from "@/domain/repositories/order.repository";

/**
 * OrderRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias** (sem eventos pendentes, como vindo do banco):
 *   alterar a entidade sem chamar update não muda o "banco";
 * - lock otimista: update só grava se a version gravada for `order.version`, e incrementa;
 *   senão → OrderVersionConflictError;
 * - update não altera userId, placedAt nem os itens.
 */
export class InMemoryOrderRepository implements OrderRepository {
  private readonly rows = new Map<string, Order>();

  constructor(orders: Order[] = []) {
    for (const o of orders) this.rows.set(o.id, clone(o));
  }

  /** Cópias de tudo o que está gravado, para asserções. */
  get items(): Order[] {
    return [...this.rows.values()].map((o) => clone(o));
  }

  findById(id: string): Promise<Order | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row ? clone(row) : null);
  }

  create(order: Order): Promise<void> {
    if (this.rows.has(order.id)) {
      throw new Error(`Pedido ${order.id} já existe (PK duplicada)`);
    }
    this.rows.set(order.id, clone(order));
    return Promise.resolve();
  }

  update(order: Order): Promise<Either<OrderVersionConflictError, void>> {
    const current = this.rows.get(order.id);
    // Como o UPDATE ... WHERE id = ? AND version = ?: sem a linha ou com outra version, nada muda.
    if (current?.version !== order.version) {
      return Promise.resolve(
        left(new OrderVersionConflictError(order.id, order.version)),
      );
    }

    this.rows.set(
      order.id,
      clone(order, {
        userId: current.userId,
        placedAt: current.placedAt,
        lines: current.lines,
        version: current.version + 1,
      }),
    );
    return Promise.resolve(right(undefined));
  }
}

type Fixed = Pick<Order, "userId" | "placedAt" | "lines" | "version">;

function clone(order: Order, fixed: Fixed = order): Order {
  return Order.restore(order.id, {
    userId: fixed.userId,
    status: order.status,
    lines: fixed.lines, // OrderLines e OrderItem são imutáveis: podem ser compartilhados
    cardLast4: order.cardLast4,
    paymentReference: order.paymentReference,
    refundReference: order.refundReference,
    failureReason: order.failureReason,
    placedAt: fixed.placedAt,
    paidAt: order.paidAt,
    failedAt: order.failedAt,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    deliveryFailedAt: order.deliveryFailedAt,
    refundedAt: order.refundedAt,
    version: fixed.version,
  });
}
