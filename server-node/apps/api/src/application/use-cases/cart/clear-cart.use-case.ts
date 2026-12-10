import type { CartRepository } from "@/domain/repositories/cart.repository";

/** Esvazia o carrinho. Idempotente. */
export class ClearCart {
  constructor(private readonly carts: CartRepository) {}

  async execute({ userId }: { userId: string }): Promise<void> {
    await this.carts.delete(userId);
  }
}
