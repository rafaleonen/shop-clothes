import { Cart } from "@/domain/entities/cart.entity";
import type { CartRepository } from "@/domain/repositories/cart.repository";

/** Idempotente: remover um produto que não está no carrinho devolve o carrinho como está. */
export class RemoveCartItem {
  constructor(private readonly carts: CartRepository) {}

  async execute({ userId, productId }: { userId: string; productId: string }): Promise<Cart> {
    const cart = await this.carts.findByUserId(userId);
    if (!cart) return Cart.create(userId);

    cart.removeItem(productId);
    await this.carts.update(cart); // carrinho que ficou vazio deixa de existir (DEL no Redis)
    return cart;
  }
}
