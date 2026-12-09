import type { OrderRepository } from "@/domain/repositories/order.repository";
import type { DB } from "../client";
import type { Order } from "@/domain/entities/order.entity";
import { left, right, type Either } from "@/core/either";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import { orderItems, orders } from "../drizzle/schema";
import { OrderMapper } from "../mappers/order.mapper";
import { and, asc, eq, sql } from "drizzle-orm";

export class DrizzleOrderRepository implements OrderRepository {
  constructor(private readonly db: DB) {}

  async findById(id: string): Promise<Order | null> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);
    if (!row) return null;

    const itemRows = await this.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, id))
      .orderBy(asc(orderItems.sku)); // a tabela não guarda posição: ordem estável por SKU

    return OrderMapper.toDomain(row, itemRows);
  }

  async create(order: Order): Promise<void> {
    // Pedido e itens juntos. Se `this.db` já for uma transação (UnitOfWork), vira um savepoint.
    await this.db.transaction(async (tx) => {
      await tx.insert(orders).values(OrderMapper.toPersistence(order));
      await tx.insert(orderItems).values(OrderMapper.toPersistenceItems(order));
    });
  }

  async update(order: Order): Promise<Either<OrderVersionConflictError, void>> {
    // Só a linha de orders: id/userId/placedAt/version não mudam pelo SET
    // (version é incrementada pelo próprio banco); os itens não mudam depois do checkout.
    const {
      id,
      userId: _userId,
      placedAt: _placedAt,
      version: _version,
      ...changes
    } = OrderMapper.toPersistence(order);

    const updated = await this.db
      .update(orders)
      .set({ ...changes, version: sql`${orders.version} + 1` })
      .where(and(eq(orders.id, id), eq(orders.version, order.version)))
      .returning({ id: orders.id });

    if (updated.length === 0) {
      return left(new OrderVersionConflictError(order.id, order.version));
    }
    return right(undefined);
  }
}
