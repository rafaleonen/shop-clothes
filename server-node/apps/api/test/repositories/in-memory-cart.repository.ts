import { Cart } from "@/domain/entities/cart.entity";
import { CartLines } from "@/domain/value-objects/cart-lines.vo";
import type { CartRepository } from "@/domain/repositories/cart.repository";

/**
 * CartRepository em memória, com o mesmo comportamento do Redis: guarda e devolve **cópias**,
 * e um carrinho vazio não existe (como um hash sem campos: `findByUserId` devolve null).
 * Sem TTL.
 */
export class InMemoryCartRepository implements CartRepository {
  private readonly rows = new Map<string, Cart>();

  constructor(carts: Cart[] = []) {
    for (const c of carts) this.save(c);
  }

  /** Cópias de todos os carrinhos gravados, para asserções. */
  get items(): Cart[] {
    return [...this.rows.values()].map((c) => clone(c));
  }

  findByUserId(userId: string): Promise<Cart | null> {
    const row = this.rows.get(userId);
    return Promise.resolve(row ? clone(row) : null);
  }

  create(cart: Cart): Promise<void> {
    this.save(cart);
    return Promise.resolve();
  }

  update(cart: Cart): Promise<void> {
    this.save(cart);
    return Promise.resolve();
  }

  delete(userId: string): Promise<void> {
    this.rows.delete(userId);
    return Promise.resolve();
  }

  private save(cart: Cart): void {
    if (cart.isEmpty) this.rows.delete(cart.userId);
    else this.rows.set(cart.userId, clone(cart));
  }
}

function clone(cart: Cart): Cart {
  // CartLine e Quantity são imutáveis: a coleção pode ser reconstruída com as mesmas linhas.
  return Cart.restore(cart.userId, { lines: CartLines.restore(cart.lines) });
}
