import type {
  OrderCursor,
  OrderFilter,
  OrderListItem,
  OrderRepository,
} from "@/domain/repositories/order.repository";
import type { DB } from "../client";
import type { Order } from "@/domain/entities/order.entity";
import { left, right, type Either } from "@/core/either";
import {
  cursorPageOf,
  mapCursorPage,
  type CursorPage,
  type CursorPageRequest,
} from "@/core/pagination";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import { orderItems, orderStatusHistory, orders, users } from "../drizzle/schema";
import { matchesTsQuery, orderNumberOf, prefixTsQuery } from "../helpers/full-text-search";
import { OrderMapper } from "../mappers/order.mapper";
import { and, asc, desc, eq, getTableColumns, inArray, or, sql, type SQL } from "drizzle-orm";

/** Sinal interno para desfazer a transação do update quando a version não confere. */
class VersionConflict extends Error {}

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

  async find(
    { userId, status, search }: OrderFilter,
    { after, pageSize }: CursorPageRequest<OrderCursor>,
  ): Promise<CursorPage<OrderListItem, OrderCursor>> {
    const fetched = await this.db
      .select({
        order: getTableColumns(orders),
        user: { id: users.id, name: users.name, email: users.email },
      })
      .from(orders)
      .leftJoin(users, eq(users.id, orders.userId))
      .where(
        and(
          userId === undefined ? undefined : eq(orders.userId, userId),
          status === undefined ? undefined : eq(orders.status, status),
          search === undefined ? undefined : searchCondition(search),
          // Keyset decrescente: os pedidos mais antigos que o último da página anterior.
          after === undefined
            ? undefined
            : sql`(${orders.placedAt}, ${orders.id}) < (${after.placedAt.toISOString()}, ${after.id})`,
        ),
      )
      // Os dois campos na mesma direção, para a comparação de linha acima valer. O índice
      // (user_id, placed_at DESC) atende o filtro por usuário.
      .orderBy(desc(orders.placedAt), desc(orders.id))
      .limit(pageSize + 1); // o item a mais só diz se há próxima página
    // A página sai das linhas cruas: os itens só são buscados para os pedidos que vão na resposta.
    const page = cursorPageOf(fetched, pageSize, ({ order }) => ({
      placedAt: new Date(order.placedAt), // a coluna vem como texto (mode "string")
      id: order.id,
    }));
    if (page.items.length === 0) return { items: [], nextCursor: null };

    // Os itens de todos os pedidos numa query só (sem N+1), agrupados por pedido.
    const itemRows = await this.db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, page.items.map((row) => row.order.id)))
      .orderBy(asc(orderItems.sku));
    const itemsByOrder = new Map<string, typeof itemRows>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    return mapCursorPage(page, (row): OrderListItem => ({
      order: OrderMapper.toDomain(row.order, itemsByOrder.get(row.order.id) ?? []),
      number: row.order.number,
      user: row.user,
    }));
  }

  async create(order: Order): Promise<void> {
    const history = OrderMapper.toPersistenceStatusChanges(order.id, order.pullStatusChanges());
    // Pedido, itens e histórico (o PENDING) juntos. Se `this.db` já for uma transação
    // (UnitOfWork), vira um savepoint.
    await this.db.transaction(async (tx) => {
      await tx.insert(orders).values(OrderMapper.toPersistence(order));
      await tx.insert(orderItems).values(OrderMapper.toPersistenceItems(order));
      if (history.length > 0) await tx.insert(orderStatusHistory).values(history);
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

    const history = OrderMapper.toPersistenceStatusChanges(id, order.pullStatusChanges());

    try {
      // Status e histórico na mesma transação: um nunca existe sem o outro.
      await this.db.transaction(async (tx) => {
        const updated = await tx
          .update(orders)
          .set({ ...changes, version: sql`${orders.version} + 1` })
          .where(and(eq(orders.id, id), eq(orders.version, order.version)))
          .returning({ id: orders.id });
        if (updated.length === 0) throw new VersionConflict();

        if (history.length > 0) await tx.insert(orderStatusHistory).values(history);
      });
      return right(undefined);
    } catch (error) {
      if (error instanceof VersionConflict) {
        return left(new OrderVersionConflictError(order.id, order.version));
      }
      throw error;
    }
  }
}

/**
 * `search` da listagem: o número do pedido (exato, pelo índice único) OU o nome do cliente
 * (full-text). O nome é buscado à parte e vira uma lista de ids (InitPlan, roda uma vez):
 * `user_id = ANY(...)` usa o índice (user_id, placed_at) e entra no BitmapOr com o do número.
 * Um OR direto com `users.name_search` (a tabela do JOIN) obrigaria a ler todos os pedidos.
 * Nada pesquisável (ex.: `"--"`) → não filtra.
 */
function searchCondition(search: string): SQL | undefined {
  const number = orderNumberOf(search);
  const query = prefixTsQuery(search);
  return or(
    number === null ? undefined : eq(orders.number, number),
    query === null
      ? undefined
      : sql`${orders.userId} = ANY(ARRAY(
          SELECT u.id FROM users u
          WHERE ${matchesTsQuery(sql`u.name_search`, "portuguese", query)}
        ))`,
  );
}
