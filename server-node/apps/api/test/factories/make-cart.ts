import { Cart, type CartProps } from "@/domain/entities/cart.entity";
import { CartLine } from "@/domain/value-objects/cart-line.vo";
import { CartLines } from "@/domain/value-objects/cart-lines.vo";
import { quantity } from "@test/helpers/value-objects";

/** Linhas a partir de pares [productId, quantidade]: cartLines([["p1", 2], ["p2", 1]]). */
export function makeCartLines(
  entries: readonly (readonly [string, number])[] = [["product-1", 2]],
): CartLines {
  return CartLines.restore(
    entries.map(([productId, qty]) =>
      CartLine.create(productId, quantity(qty)),
    ),
  );
}

/** Carrinho já existente (via restore). Padrão: 2 unidades de product-1. O id é o userId. */
export function makeCart(
  override: Partial<CartProps> = {},
  userId = "user-1",
): Cart {
  return Cart.restore(userId, {
    lines: makeCartLines(),
    ...override,
  });
}
