import type { Cart } from "@/domain/entities/cart.entity";
import type { CartResponse } from "@/presentation/schemas/cart.schemas";

export const CartPresenter = {
  toHttp(cart: Cart): CartResponse {
    return {
      items: cart.lines.map((line) => ({ productId: line.productId, quantity: line.quantity.value })),
      totalQuantity: cart.totalQuantity,
    };
  },
};
