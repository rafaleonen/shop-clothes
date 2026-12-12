import type { Repositories } from "@/application/ports/unit-of-work";
import type { DB } from "../client";
import { DrizzleCategoryRepository } from "./drizzle-category.repository";
import { DrizzleIdempotencyRepository } from "./drizzle-idempotency.repository";
import { DrizzleInboxRepository } from "./drizzle-inbox.repository";
import { DrizzleOrderRepository } from "./drizzle-order.repository";
import { DrizzleOutboxRepository } from "./drizzle-outbox.repository";
import { DrizzleProductRepository } from "./drizzle-product.repository";
import { DrizzleRefreshTokenRepository } from "./drizzle-refresh-token.repository";
import { DrizzleStockRepository } from "./drizzle-stock.repository";
import { DrizzleUserRepository } from "./drizzle-user.repository";
import { PostgresJobLock } from "./postgres-job-lock";

/**
 * Todos os repositórios ligados ao mesmo `db`. Recebe o db normal (composition-root, fora de
 * transação) ou uma transação aberta (DrizzleUnitOfWork). Repositório novo entra aqui e em
 * `Repositories` (application/ports/unit-of-work.ts).
 */
export function createRepositories(db: DB): Repositories {
  return {
    categories: new DrizzleCategoryRepository(db),
    products: new DrizzleProductRepository(db),
    orders: new DrizzleOrderRepository(db),
    stock: new DrizzleStockRepository(db),
    users: new DrizzleUserRepository(db),
    refreshTokens: new DrizzleRefreshTokenRepository(db),
    outbox: new DrizzleOutboxRepository(db),
    inbox: new DrizzleInboxRepository(db),
    idempotencyKeys: new DrizzleIdempotencyRepository(db),
    jobLocks: new PostgresJobLock(db),
  };
}
