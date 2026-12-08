import type { Cart } from "@/domain/entities/cart.entity";

// Implementado no Redis (hash cart:{userId}, TTL renovado a cada escrita).
export interface CartRepository {
  findByUserId(userId: string): Promise<Cart | null>;
  /** Grava um carrinho novo. */
  create(cart: Cart): Promise<void>;
  /** Grava as linhas de um carrinho existente. */
  update(cart: Cart): Promise<void>;
  /** Apaga o carrinho (ex.: depois do checkout). */
  delete(userId: string): Promise<void>;
}
