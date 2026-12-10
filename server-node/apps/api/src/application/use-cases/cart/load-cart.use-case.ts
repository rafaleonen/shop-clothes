import { Cart } from "@/domain/entities/cart.entity";
import type { CartRepository } from "@/domain/repositories/cart.repository";

/** O carrinho do usuário; quem nunca adicionou nada (ou teve o carrinho expirado) recebe um vazio. */
export class LoadCart {
  constructor(private readonly carts: CartRepository) {}

  async execute({ userId }: { userId: string }): Promise<Cart> {
    return (await this.carts.findByUserId(userId)) ?? Cart.create(userId);
  }
}
