import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

export type Order = ApiResponse<"/orders/me/{id}", "get">;
export type OrderItem = Order["items"][number];
export type OrderStatus = Order["status"];

/** Linha do tempo em ordem cronológica (o primeiro é sempre `PENDING`). */
export type OrderHistory = ApiResponse<"/orders/me/{id}/history", "get">;
export type OrderHistoryEntry = OrderHistory[number];

export type OrdersPage = ApiResponse<"/orders/me", "get">;
/**
 * Item das listagens (`/orders/me` e `/orders`): o pedido mais o `number` (sequencial, o
 * "#123" da tela) e o `user` (LEFT JOIN; `null` se sumir). O detalhe (`Order`) não traz os dois.
 */
export type OrderListItem = OrdersPage["items"][number];
export type OrderCustomer = NonNullable<OrderListItem["user"]>;

/**
 * Filtros de "meus pedidos"; o `cursor` é controlado pela query infinita. `search`: o número
 * do pedido (`123` ou `#123`).
 */
export type MyOrdersListParams = Omit<ApiQuery<"/orders/me", "get">, "cursor">;
/**
 * Filtros do painel (cliente e status). `search`: o número do pedido (`123` ou `#123`) ou o
 * nome do cliente (prefixos).
 */
export type OrdersListParams = Omit<ApiQuery<"/orders", "get">, "cursor">;

/** Uma página da listagem do painel: os filtros mais o `cursor` (ausente = primeira). */
export type OrdersPageParams = OrdersListParams & { cursor?: string };

export type PlaceOrderInput = ApiBody<"/orders", "post"> & {
  /**
   * Gere uma vez por tentativa de compra (ex.: `crypto.randomUUID()` ao abrir o
   * checkout) e reuse no reenvio: a mesma chave devolve o mesmo pedido em vez de
   * criar outro.
   */
  idempotencyKey: string;
};
