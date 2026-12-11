import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

export type Order = ApiResponse<"/orders/me/{id}", "get">;
export type OrderItem = Order["items"][number];
export type OrderStatus = Order["status"];

/** Linha do tempo em ordem cronológica (o primeiro é sempre `PENDING`). */
export type OrderHistory = ApiResponse<"/orders/me/{id}/history", "get">;
export type OrderHistoryEntry = OrderHistory[number];

export type OrdersPage = ApiResponse<"/orders/me", "get">;

/** Filtros de "meus pedidos"; o `cursor` é controlado pela query infinita. */
export type MyOrdersListParams = Omit<ApiQuery<"/orders/me", "get">, "cursor">;
/** Filtros do painel (cliente e status). */
export type OrdersListParams = Omit<ApiQuery<"/orders", "get">, "cursor">;

export type PlaceOrderInput = ApiBody<"/orders", "post"> & {
  /**
   * Gere uma vez por tentativa de compra (ex.: `crypto.randomUUID()` ao abrir o
   * checkout) e reuse no reenvio: a mesma chave devolve o mesmo pedido em vez de
   * criar outro.
   */
  idempotencyKey: string;
};
