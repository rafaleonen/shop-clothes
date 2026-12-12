import { left, right, type Either } from "@/core/either";
import type { Cart } from "@/domain/entities/cart.entity";
import { CartLineNotFoundError } from "@/domain/errors/cart.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type { CartRepository } from "@/domain/repositories/cart.repository";
import { Quantity } from "@/domain/value-objects/quantity.vo";

export interface ChangeCartItemQuantityInput {
  userId: string;
  productId: string;
  /** A nova quantidade (não um incremento). Para tirar o produto, use RemoveCartItem. */
  quantity: number;
}

/** Troca a quantidade de um produto que já está no carrinho. */
export class ChangeCartItemQuantity {
  constructor(private readonly carts: CartRepository) {}

  async execute(
    input: ChangeCartItemQuantityInput,
  ): Promise<Either<InvalidValueError | CartLineNotFoundError, Cart>> {
    const quantity = Quantity.of(input.quantity);
    if (quantity.isLeft()) return left(quantity.value);

    const cart = await this.carts.findByUserId(input.userId);
    if (!cart) return left(new CartLineNotFoundError(input.productId));

    const changed = cart.changeQuantity(input.productId, quantity.value);
    if (changed.isLeft()) return left(changed.value);

    await this.carts.update(cart);
    return right(cart);
  }
}
