import {
  DEFAULT_PAGE_SIZE,
  type CursorPage,
} from "@/core/pagination";
import type { Order } from "@/domain/entities/order.entity";
import type { OrderStatus } from "@/domain/enums/order.enums";
import type {
  OrderCursor,
  OrderRepository,
} from "@/domain/repositories/order.repository";

export interface LoadOrdersInput {
  /** Só os pedidos deste usuário (a loja sempre passa o `sub`; o painel, se quiser). */
  userId?: string;
  status?: OrderStatus;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: OrderCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/** Uma página de pedidos com os itens, do mais recente para o mais antigo. */
export class LoadOrders {
  constructor(private readonly orders: OrderRepository) {}

  execute({
    userId,
    status,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadOrdersInput = {}): Promise<CursorPage<Order, OrderCursor>> {
    return this.orders.find(
      {
        ...(userId !== undefined && { userId }),
        ...(status !== undefined && { status }),
      },
      { pageSize, ...(cursor !== undefined && { after: cursor }) },
    );
  }
}
