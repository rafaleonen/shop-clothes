import { apiRequest } from "../../shared/api";
import type {
  MyOrdersListParams,
  Order,
  OrderHistory,
  OrdersListParams,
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

// Painel (token `admin`): qualquer pedido. Não há rota para mudar o status: ele avança
// pelos eventos (pagamento, entrega).

export function listOrders(
  params: OrdersListParams & { cursor?: string },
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
