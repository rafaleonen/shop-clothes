import pino from "pino";
import type { Clock } from "@/application/ports/clock";
import type { Store } from "@/application/ports/store";
import type { Repositories } from "@/application/ports/unit-of-work";
import { loadConfig } from "@/infrastructure/config/env";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import { buildApp } from "@/main/app";
import { createHttpDependencies } from "@/main/http-dependencies";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryStore } from "@test/fakes/in-memory-store";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOrderStatusHistoryReader } from "@test/repositories/in-memory-order-status-history.reader";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { InMemoryStockOverviewReader } from "@test/repositories/in-memory-stock-overview.reader";
import { InMemoryStockMovementReader } from "@test/repositories/in-memory-stock-movement.reader";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import type { CartRepository } from "@/domain/repositories/cart.repository";

export interface TestAppOptions {
  /** Repositórios em memória a usar; os ausentes nascem vazios. */
  repositories?: Partial<Repositories>;
  /** Carrinhos (no app real, Redis). Padrão: vazio. */
  carts?: CartRepository;
  /** Padrão: FixedClock em 2026-01-01T10:00:00Z. */
  clock?: Clock;
  /** Imagens de produto (no app real, S3). Padrão: InMemoryStore vazio. */
  store?: Store;
  /** Padrão: o PRODUCT_IMAGE_MAX_BYTES da config (5 MiB). */
  productImageMaxBytes?: number;
}

/**
 * O app de verdade (plugins, error handler, rotas, casos de uso), com config de teste, log
 * desligado, repositórios em memória, FakeTokenGenerator ("fake-token:<aud>:<sub>"),
 * FakeHasher ("hashed:<senha>"), FakeRefreshTokenGenerator ("refresh-1", hash "hash:<token>")
 * e FixedClock.
 * Sem Postgres/Redis/RabbitMQ: serve para testar plugins e rotas via `app.inject`.
 * Rotas extras do teste entram antes do primeiro `inject` (o Fastify fecha o registro no ready).
 */
export function makeTestApp({
  repositories = {},
  carts = new InMemoryCartRepository(),
  clock = new FixedClock(),
  store = new InMemoryStore(),
  productImageMaxBytes,
}: TestAppOptions = {}) {
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    ...(productImageMaxBytes !== undefined && {
      PRODUCT_IMAGE_MAX_BYTES: String(productImageMaxBytes),
    }),
  });
  // A mesma UnitOfWork entrega os repositórios: o que um caso de uso grava numa transação
  // aparece nas leituras das outras rotas.
  // O extrato lê os movimentos gravados por este mesmo repositório de estoque.
  const stock =
    repositories.stock instanceof InMemoryStockRepository
      ? repositories.stock
      : new InMemoryStockRepository();
  // O histórico lê o que este mesmo repositório de pedidos gravou, e a listagem de pedidos
  // traz o cliente destes mesmos usuários.
  const users =
    repositories.users instanceof InMemoryUserRepository
      ? repositories.users
      : new InMemoryUserRepository();
  const orders =
    repositories.orders instanceof InMemoryOrderRepository
      ? repositories.orders
      : new InMemoryOrderRepository([], users);
  // A listagem do estoque junta este mesmo estoque com estes mesmos produtos, e o `inStock` da
  // listagem de produtos (`loadStock`) lê este mesmo estoque.
  const products = (
    repositories.products instanceof InMemoryProductRepository
      ? repositories.products
      : new InMemoryProductRepository()
  ).useStock(stock);
  const unitOfWork = new InMemoryUnitOfWork({ ...repositories, stock, orders, products, users });
  const http = createHttpDependencies({
    repositories: unitOfWork.repositories,
    carts,
    stockMovements: new InMemoryStockMovementReader(stock),
    stockOverview: new InMemoryStockOverviewReader(stock, products),
    orderStatusHistory: new InMemoryOrderStatusHistoryReader(orders),
    unitOfWork,
    idGenerator: new UuidIdGenerator(),
    store,
    productImageMaxBytes: config.PRODUCT_IMAGE_MAX_BYTES,
    tokens: new FakeTokenGenerator(),
    hasher: new FakeHasher(),
    clock,
    logger: new SpyLogger(),
    refreshTokenGenerator: new FakeRefreshTokenGenerator(),
    refreshTokenTtlSeconds: config.REFRESH_TOKEN_TTL_SECONDS,
    secureCookies: false,
  });
  return buildApp({ config, pino: pino({ level: "silent" }), http });
}
