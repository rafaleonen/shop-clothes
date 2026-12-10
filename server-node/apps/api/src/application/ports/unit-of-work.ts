import type { Either } from "@/core/either";
import type { IdempotencyRepository } from "./idempotency";
import type { InboxRepository } from "./inbox";
import type { JobLock } from "./job-lock";
import type { OutboxRepository } from "./outbox";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { OrderRepository } from "@/domain/repositories/order.repository";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import type { StockRepository } from "@/domain/repositories/stock.repository";
import type { RefreshTokenRepository } from "@/domain/repositories/refresh-token.repository";
import type { UserRepository } from "@/domain/repositories/user.repository";

/** Os repositórios disponíveis dentro de uma unidade de trabalho (todos na mesma transação). */
export interface Repositories {
  categories: CategoryRepository;
  products: ProductRepository;
  orders: OrderRepository;
  stock: StockRepository;
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  /** Eventos a publicar (pullEvents), gravados junto com o agregado. */
  outbox: OutboxRepository;
  /** Mensagens já processadas por cada consumer (idempotência). */
  inbox: InboxRepository;
  /** Idempotency-Key das requisições HTTP, gravada junto com o efeito. */
  idempotencyKeys: IdempotencyRepository;
  /** Exclusão mútua entre réplicas para rotinas periódicas (lock da transação). */
  jobLocks: JobLock;
}

/**
 * Executa várias escritas de forma atômica: ou todas valem, ou nenhuma.
 *
 *   const result = await uow.run(async ({ orders, products }) => {
 *     const created = await products.create(product);
 *     if (created.isLeft()) return created; // left → ROLLBACK
 *     await orders.create(order);
 *     return right(order.id);              // right → COMMIT
 *   });
 *
 * - `right` → commit; o resultado é devolvido.
 * - `left` → **rollback** (nada do que foi escrito fica); o mesmo `left` é devolvido.
 *   Assim um erro de negócio no meio do caso de uso não deixa metade gravada.
 * - exceção (bug, banco fora do ar) → rollback e a exceção sobe.
 *
 * Use só os repositórios recebidos no callback: os do composition-root ficam fora da transação.
 */
export interface UnitOfWork {
  run<L, R>(
    work: (repositories: Repositories) => Promise<Either<L, R>>,
  ): Promise<Either<L, R>>;
}
