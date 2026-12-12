import type { Redis } from "ioredis";
import { Cart } from "@/domain/entities/cart.entity";
import type { CartRepository } from "@/domain/repositories/cart.repository";
import { CartLine } from "@/domain/value-objects/cart-line.vo";
import { CartLines } from "@/domain/value-objects/cart-lines.vo";
import { Quantity } from "@/domain/value-objects/quantity.vo";

/**
 * Carrinho no Redis: um hash por usuário.
 *
 *   cart:{userId}  →  { [productId]: "quantidade" }
 *
 * Sem preço: ele é copiado do produto só no checkout (OrderPricingService).
 * O TTL é renovado a cada escrita: carrinho abandonado expira sozinho.
 */
export class RedisCartRepository implements CartRepository {
  constructor(
    private readonly redis: Redis,
    private readonly ttlSeconds: number,
  ) {}

  static key(userId: string): string {
    return `cart:${userId}`;
  }

  async findByUserId(userId: string): Promise<Cart | null> {
    const key = RedisCartRepository.key(userId);
    // Chave inexistente (ou expirada) volta como {}.
    const hash = await this.redis.hgetall(key);

    const entries = Object.entries(hash);
    if (entries.length === 0) return null;

    // Mapper Redis → domínio: restore, sem validar (os dados foram gravados por nós).
    const lines = entries.map(([productId, qty]) =>
      CartLine.create(productId, Quantity.restore(Number(qty))),
    );
    return Cart.restore(userId, { lines: CartLines.restore(lines) });
  }

  // No Redis, criar e atualizar são a mesma escrita. Os dois métodos existem
  // pela convenção do domínio: quem sabe se o carrinho é novo é o caso de uso.
  create(cart: Cart): Promise<void> {
    return this.write(cart);
  }

  update(cart: Cart): Promise<void> {
    return this.write(cart);
  }

  async delete(userId: string): Promise<void> {
    await this.redis.del(RedisCartRepository.key(userId));
  }

  /**
   * Regrava o hash inteiro: linhas removidas do carrinho precisam sumir do Redis.
   * MULTI/EXEC aplica DEL + HSET + EXPIRE de uma vez, então ninguém lê um
   * carrinho pela metade. Carrinho vazio vira só o DEL (HSET não aceita zero campos).
   *
   * Duas escritas simultâneas do mesmo usuário (duas abas): a última vence.
   * Aceitável para carrinho; se precisar, usar WATCH (lock otimista do Redis).
   */
  private async write(cart: Cart): Promise<void> {
    const key = RedisCartRepository.key(cart.userId);
    const tx = this.redis.multi().del(key);

    if (!cart.isEmpty) {
      const fields = Object.fromEntries(
        cart.lines.map((line) => [line.productId, String(line.quantity.value)]),
      );
      tx.hset(key, fields).expire(key, this.ttlSeconds);
    }

    const results = await tx.exec();
    // exec devolve [erro, resultado] por comando; null se a transação foi abortada.
    const failed = results?.find(([err]) => err !== null);
    if (!results || failed) {
      throw new Error(`Falha ao gravar o carrinho ${key}`, {
        cause: failed?.[0],
      });
    }
  }
}
