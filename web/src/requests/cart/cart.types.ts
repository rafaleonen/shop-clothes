import type { ApiBody, ApiResponse } from "../../shared/api";

/** Linhas produto → quantidade, sem preço (copiado no checkout). */
export type Cart = ApiResponse<"/cart", "get">;
export type CartItem = Cart["items"][number];

/** `quantity` é somada ao que já está no carrinho. */
export type AddCartItemInput = ApiBody<"/cart/items", "post">;
/** `quantity` substitui a atual. */
export type UpdateCartItemInput = ApiBody<"/cart/items/{productId}", "patch">;
