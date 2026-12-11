import { apiRequest } from "../../shared/api";
import type {
  AddCartItemInput,
  Cart,
  UpdateCartItemInput,
} from "./cart.types";

// Tudo com token `store`: o carrinho é do usuário do token. Toda alteração devolve o
// carrinho inteiro.

/** Vazio se ainda não existe. */
export function getCart(signal?: AbortSignal) {
  return apiRequest<Cart>("/cart", { audience: "store", signal });
}

/** Produto inexistente dá 404; fora de venda, 422. O estoque só é conferido no checkout. */
export function addCartItem(input: AddCartItemInput) {
  return apiRequest<Cart>("/cart/items", {
    method: "POST",
    body: input,
    audience: "store",
  });
}

/** Produto que não está no carrinho dá 404. */
export function updateCartItem({
  productId,
  quantity,
}: { productId: string } & UpdateCartItemInput) {
  return apiRequest<Cart>(`/cart/items/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    body: { quantity },
    audience: "store",
  });
}

/** Idempotente. */
export function removeCartItem(productId: string) {
  return apiRequest<Cart>(`/cart/items/${encodeURIComponent(productId)}`, {
    method: "DELETE",
    audience: "store",
  });
}

/** Esvazia (204, idempotente). */
export function clearCart() {
  return apiRequest<void>("/cart", { method: "DELETE", audience: "store" });
}
