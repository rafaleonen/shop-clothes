import { InMemoryJobLock } from "@test/fakes/in-memory-job-lock";
import type { Either } from "@/core/either";
import type {
  Repositories,
  UnitOfWork,
} from "@/application/ports/unit-of-work";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryIdempotencyRepository } from "@test/repositories/in-memory-idempotency.repository";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";

/**
 * Fake que sabe se desfazer: `snapshot()` devolve uma função que volta ao estado daquele momento.
 * A InMemoryUnitOfWork tira o snapshot no começo do `run` e o aplica num rollback.
 */
export interface Rollbackable {
  snapshot(): () => void;
}

const isRollbackable = (value: unknown): value is Rollbackable =>
  typeof (value as Partial<Rollbackable>).snapshot === "function";

/**
 * UnitOfWork para testes de caso de uso: entrega os repositórios em memória e registra
 * quantas unidades terminaram em commit (right) ou rollback (left / exceção).
 *
 * Num rollback, **só desfaz as escritas dos fakes `Rollbackable`** (hoje: inbox, outbox, chaves de
 * idempotência, pedidos e estoque, cujo efeito num retry depende disso). Os demais não têm transação: para conferir que um caso de
 * uso não deixa nada pela metade, verifique `rollbacks` e o resultado devolvido; o rollback de
 * verdade é coberto por DrizzleUnitOfWork (unit + integração).
 *
 *   const categories = new InMemoryCategoryRepository();
 *   const uow = new InMemoryUnitOfWork({
 *     categories,
 *     products: new InMemoryProductRepository([], categories),
 *   });
 */
export class InMemoryUnitOfWork implements UnitOfWork {
  readonly repositories: Repositories;
  commits = 0;
  rollbacks = 0;

  constructor(repositories: Partial<Repositories> = {}) {
    this.repositories = {
      categories: repositories.categories ?? new InMemoryCategoryRepository(),
      products: repositories.products ?? new InMemoryProductRepository(),
      orders: repositories.orders ?? new InMemoryOrderRepository(),
      stock: repositories.stock ?? new InMemoryStockRepository(),
      users: repositories.users ?? new InMemoryUserRepository(),
      refreshTokens:
        repositories.refreshTokens ?? new InMemoryRefreshTokenRepository(),
      outbox: repositories.outbox ?? new InMemoryOutboxRepository(),
      inbox: repositories.inbox ?? new InMemoryInboxRepository(),
      idempotencyKeys: repositories.idempotencyKeys ?? new InMemoryIdempotencyRepository(),
      jobLocks: repositories.jobLocks ?? new InMemoryJobLock(),
    };
  }

  async run<L, R>(
    work: (repositories: Repositories) => Promise<Either<L, R>>,
  ): Promise<Either<L, R>> {
    const undo = Object.values(this.repositories)
      .filter(isRollbackable)
      .map((repository) => repository.snapshot());

    try {
      const result = await work(this.repositories);
      if (result.isLeft()) {
        this.rollback(undo);
      } else {
        this.commits++;
      }
      return result;
    } catch (error) {
      this.rollback(undo);
      throw error;
    }
  }

  private rollback(undo: readonly (() => void)[]): void {
    this.rollbacks++;
    for (const restore of undo) restore();
  }
}
