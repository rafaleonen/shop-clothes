import {
  DEFAULT_PAGE_SIZE,
  type CursorPage,
} from "@/core/pagination";
import type { OrderStatus } from "@/domain/enums/order.enums";
import type {
  OrderCursor,
  OrderListItem,
  OrderRepository,
} from "@/domain/repositories/order.repository";

export interface LoadOrdersInput {
  /** Só os pedidos deste usuário (a loja sempre passa o `sub`; o painel, se quiser). */
  userId?: string;
  status?: OrderStatus;
  /** Número do pedido (`123`/`#123`) ou parte do nome do cliente; ausente ou vazio = todos. */
  search?: string;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: OrderCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/**
 * Uma página de pedidos com os itens, o número e o cliente (LEFT JOIN), do mais recente para o
 * mais antigo.
 */
export class LoadOrders {
  constructor(private readonly orders: OrderRepository) {}

  execute({
    userId,
    status,
    search,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadOrdersInput = {}): Promise<CursorPage<OrderListItem, OrderCursor>> {
    const term = search?.trim();
    return this.orders.find(
      {
        ...(userId !== undefined && { userId }),
        ...(status !== undefined && { status }),
        ...(term && { search: term }),
      },
      { pageSize, ...(cursor !== undefined && { after: cursor }) },
    );
  }
}
