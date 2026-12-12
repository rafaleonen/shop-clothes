import {
  paginateAfter,
  type CursorPage,
  type CursorPageRequest,
} from "@/core/pagination";
import { left, right, type Either } from "@/core/either";
import { Order, type OrderStatusChange } from "@/domain/entities/order.entity";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import type {
  OrderCursor,
  OrderFilter,
  OrderListItem,
  OrderRepository,
} from "@/domain/repositories/order.repository";
import type { Rollbackable } from "@test/fakes/in-memory-unit-of-work";
import type { InMemoryUserRepository } from "./in-memory-user.repository";
import { isSearchable, matchesSearch } from "./search";

/**
 * OrderRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias** (sem eventos pendentes, como vindo do banco):
 *   alterar a entidade sem chamar update não muda o "banco";
 * - lock otimista: update só grava se a version gravada for `order.version`, e incrementa;
 *   senão → OrderVersionConflictError;
 * - update não altera userId, placedAt nem os itens;
 * - create/update gravam as mudanças de status pendentes (`pullStatusChanges`) em `history`,
 *   como o Drizzle grava em order_status_history (lidas pelo InMemoryOrderStatusHistoryReader);
 * - `number` como a identity `orders.number`: 1, 2, 3... na ordem de gravação (os pedidos do
 *   construtor primeiro), nunca reaproveitado (um rollback não devolve o número, como uma
 *   sequence do Postgres);
 * - find traz o cliente do repositório de usuários, **se receber** um (como o LEFT JOIN; sem
 *   ele, `user: null`), e busca pelo número (`123`/`#123`) ou pelo nome do cliente
 *   (`matchesSearch`, sem radical);
 * - `Rollbackable`: um rollback da InMemoryUnitOfWork desfaz o que foi gravado no `run`.
 */
export class InMemoryOrderRepository implements OrderRepository, Rollbackable {
  private rows = new Map<string, Order>();
  private recorded: RecordedChange[] = [];
  /** `orders.number` de cada pedido gravado (fora do snapshot: a sequence não volta). */
  private readonly numbers = new Map<string, number>();
  private lastNumber = 0;

  constructor(
    orders: Order[] = [],
    private readonly users?: InMemoryUserRepository,
  ) {
    for (const o of orders) {
      this.rows.set(o.id, clone(o));
      this.assignNumber(o.id);
    }
  }

  /** O número que o "banco" deu ao pedido (`undefined` se não foi gravado). */
  numberOf(orderId: string): number | undefined {
    return this.numbers.get(orderId);
  }

  /** Cópias de tudo o que está gravado, para asserções. */
  get items(): Order[] {
    return [...this.rows.values()].map((o) => clone(o));
  }

  /** O histórico gravado, na ordem de gravação (a posição + 1 faz o papel da identity). */
  get history(): RecordedChange[] {
    return [...this.recorded];
  }

  snapshot(): () => void {
    const saved = new Map(this.rows);
    const savedHistory = [...this.recorded];
    return () => {
      this.rows = saved;
      this.recorded = savedHistory;
    };
  }

  find(
    { userId, status, search }: OrderFilter,
    page: CursorPageRequest<OrderCursor>,
  ): Promise<CursorPage<OrderListItem, OrderCursor>> {
    const keyOf = ({ order }: OrderListItem): OrderCursor => ({
      placedAt: order.placedAt,
      id: order.id,
    });
    // Decrescente nos dois campos, como `ORDER BY placed_at DESC, id DESC`.
    const compare = (a: OrderCursor, b: OrderCursor) =>
      b.placedAt.getTime() - a.placedAt.getTime() || b.id.localeCompare(a.id);
    const usersById = new Map(
      (this.users?.items ?? []).map((u) => [
        u.id,
        { id: u.id, name: u.name.value, email: u.email.value },
      ]),
    );
    const searchedNumber = search === undefined ? null : numberOf(search);

    const matching = [...this.rows.values()]
      .filter((o) => userId === undefined || o.userId === userId)
      .filter((o) => status === undefined || o.status === status)
      .map((o): OrderListItem => ({
        order: clone(o),
        number: this.numbers.get(o.id) ?? 0,
        user: usersById.get(o.userId) ?? null,
      }))
      .filter(
        ({ number, user }) =>
          (searchedNumber === null && !isSearchable(search)) ||
          number === searchedNumber ||
          (isSearchable(search) && user !== null && matchesSearch(search, user.name)),
      )
      .sort((a, b) => compare(keyOf(a), keyOf(b)));
    return Promise.resolve(paginateAfter(matching, page, keyOf, compare));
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
    this.assignNumber(order.id);
    this.record(order);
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
    this.record(order);
    return Promise.resolve(right(undefined));
  }

  private assignNumber(orderId: string): void {
    this.lastNumber += 1;
    this.numbers.set(orderId, this.lastNumber);
  }

  private record(order: Order): void {
    for (const change of order.pullStatusChanges()) {
      this.recorded.push({ ...change, orderId: order.id });
    }
  }
}

/** Como o `orderNumberOf` do Drizzle: `123` ou `#123`. */
function numberOf(search: string): number | null {
  const match = /^#?(\d{1,15})$/.exec(search.trim());
  return match?.[1] === undefined ? null : Number(match[1]);
}

export interface RecordedChange extends OrderStatusChange {
  readonly orderId: string;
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
