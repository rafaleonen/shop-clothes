import type { Cart } from "./cart.types";

/** Chave de cache do carrinho: um só, o do usuário logado na loja. */
export const cartKeys = {
  all: ["cart"] as const,
};

export const EMPTY_CART: Cart = { items: [], totalQuantity: 0 };
