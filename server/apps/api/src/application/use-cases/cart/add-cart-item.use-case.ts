import { left, right, type Either } from "@/core/either";
import { Cart } from "@/domain/entities/cart.entity";
import {
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/domain/errors/product.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type { CartRepository } from "@/domain/repositories/cart.repository";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import { Quantity } from "@/domain/value-objects/quantity.vo";

export interface AddCartItemInput {
  userId: string;
  productId: string;
  quantity: number;
}

export type AddCartItemError =
  | InvalidValueError
  | ProductNotFoundError
  | ProductUnavailableError;

/**
 * Adiciona o produto ou soma à quantidade que já está no carrinho. Só entra produto à venda.
 * O estoque não é conferido aqui: a reserva é no checkout (o carrinho não segura unidades).
 */
export class AddCartItem {
  constructor(
    private readonly carts: CartRepository,
    private readonly products: ProductRepository,
  ) {}

  async execute(input: AddCartItemInput): Promise<Either<AddCartItemError, Cart>> {
    const quantity = Quantity.of(input.quantity);
    if (quantity.isLeft()) return left(quantity.value);

    const product = await this.products.findById(input.productId);
    if (!product) return left(new ProductNotFoundError(input.productId));
    if (!product.isActive) return left(new ProductUnavailableError(input.productId));

    const existing = await this.carts.findByUserId(input.userId);
    const cart = existing ?? Cart.create(input.userId);

    const added = cart.addItem(product.id, quantity.value); // soma acima de Quantity.MAX falha
    if (added.isLeft()) return left(added.value);

    await (existing ? this.carts.update(cart) : this.carts.create(cart));
    return right(cart);
  }
}
