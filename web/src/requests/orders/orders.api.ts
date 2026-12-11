import { apiRequest } from "../../shared/api";
import type {
  MyOrdersListParams,
  Order,
  OrderHistory,
  OrdersPageParams,
  OrdersPage,
  PlaceOrderInput,
} from "./orders.types";

// Loja (token `store`): só os pedidos do usuário do token.

/**
 * Checkout: o carrinho vira o pedido (`PENDING`) e é esvaziado. Responde 201.
 * Erros: carrinho vazio ou cartão inválido (422), sem estoque (409), produto que saiu
 * do catálogo (404), recurso ocupado (503: repita com a mesma chave).
 */
export function placeOrder({ cardLast4, idempotencyKey }: PlaceOrderInput) {
  return apiRequest<Order>("/orders", {
    method: "POST",
    body: { cardLast4 },
    headers: { "Idempotency-Key": idempotencyKey },
    audience: "store",
  });
}

/** Do mais recente para o mais antigo. */
export function listMyOrders(
  params: MyOrdersListParams & { cursor?: string },
  signal?: AbortSignal,
) {
  return apiRequest<OrdersPage>("/orders/me", {
    query: params,
    audience: "store",
    signal,
  });
}

/** O pedido de outro usuário responde 404. */
export function getMyOrder(id: string, signal?: AbortSignal) {
  return apiRequest<Order>(`/orders/me/${encodeURIComponent(id)}`, {
    audience: "store",
    signal,
  });
}

export function getMyOrderHistory(id: string, signal?: AbortSignal) {
  return apiRequest<OrderHistory>(
    `/orders/me/${encodeURIComponent(id)}/history`,
    { audience: "store", signal },
  );
}

// Painel (token `admin`): qualquer pedido. O status avança pelos eventos (pagamento,
// entrega); o único comando do painel é o envio (`shipOrder`).

export function listOrders(
  params: OrdersPageParams,
  signal?: AbortSignal,
) {
  return apiRequest<OrdersPage>("/orders", {
    query: params,
    audience: "admin",
    signal,
  });
}

export function getOrder(id: string, signal?: AbortSignal) {
  return apiRequest<Order>(`/orders/${encodeURIComponent(id)}`, {
    audience: "admin",
    signal,
  });
}

export function getOrderHistory(id: string, signal?: AbortSignal) {
  return apiRequest<OrderHistory>(
    `/orders/${encodeURIComponent(id)}/history`,
    { audience: "admin", signal },
  );
}

/**
 * Despacha um pedido pago (`PAID → SHIPPED`); o delivery começa a entrega. Repetir num
 * pedido já despachado devolve 200 sem mudar nada. Erros: pedido não pago ou alterado ao
 * mesmo tempo (409, `invalid_order_transition` / `order_version_conflict`), inexistente
 * (404), recurso ocupado (503).
 */
export function shipOrder(id: string) {
  return apiRequest<Order>(`/orders/${encodeURIComponent(id)}/ship`, {
    method: "POST",
    audience: "admin",
  });
}
