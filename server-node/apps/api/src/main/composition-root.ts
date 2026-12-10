import type { Logger as PinoInstance } from "pino";
import type { Config } from "@/infrastructure/config/env";
import type { Logger } from "@/application/ports/logger";
import type {
  Repositories,
  UnitOfWork,
} from "@/application/ports/unit-of-work";
import {
  createPinoInstance,
  PinoLogger,
} from "@/infrastructure/logging/pino-logger";
import { createDatabase } from "@/infrastructure/persistence/client";
import { DrizzleUnitOfWork } from "@/infrastructure/persistence/drizzle-unit-of-work";
import { createRepositories } from "@/infrastructure/persistence/repositories";
import { createRedisClient } from "@/infrastructure/redis/redis-client";
import { RedisCartRepository } from "@/infrastructure/redis/repositories/redis-cart.repository";
import { RedisBestSellersRanking } from "@/infrastructure/redis/read-models/redis-best-sellers-ranking";
import { RecordBestSellersOnOrderPaid } from "@/application/use-cases/best-sellers/record-best-sellers-on-order-paid.use-case";
import { connectRabbitMq } from "@/infrastructure/messaging/rabbitmq-connection";
import { RabbitMqPublisher } from "@/infrastructure/messaging/rabbitmq-publisher";
import { RabbitMqConsumer } from "@/infrastructure/messaging/rabbitmq-consumer";
import {
  OrderPaidBestSellersConsumer,
  orderPaidBestSellersQueue,
} from "@/infrastructure/messaging/consumers/order-paid-best-sellers.consumer";
import {
  OrderPaymentFailedStockReleaseConsumer,
  orderPaymentFailedStockReleaseQueue,
} from "@/infrastructure/messaging/consumers/order-payment-failed-stock-release.consumer";
import { ReleaseStockOnPaymentFailed } from "@/application/use-cases/stock/release-stock-on-payment-failed.use-case";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { SystemClock } from "@/infrastructure/clock/system-clock";
import { PublishOutboxBatch } from "@/application/use-cases/outbox/publish-outbox-batch.use-case";
import { OutboxRelay } from "@/infrastructure/messaging/outbox-relay";
import { JoseTokenGenerator } from "@/infrastructure/crypto/jose-token-generator";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import { Argon2Hasher } from "@/infrastructure/crypto/argon2-hasher";
import { CryptoRefreshTokenGenerator } from "@/infrastructure/crypto/crypto-refresh-token-generator";
import {
  createHttpDependencies,
  type HttpDependencies,
} from "./http-dependencies";

/**
 * Tudo o que a aplicação precisa, já montado. Os campos são tipados pelas **portas**
 * (CategoryRepository, Logger...), não pelas classes concretas: quem consome o container
 * não sabe que por trás tem Drizzle, Pino ou Redis (inversão de dependência).
 */
export interface Container {
  config: Config;
  pino: PinoInstance; // o Fastify precisa da instância do pino, não da porta
  logger: Logger;
  /** Fora de transação: leituras e escritas de um agregado só. */
  repositories: Repositories;
  /** Várias escritas atômicas (ex.: checkout grava pedido, estoque e outbox juntos). */
  unitOfWork: UnitOfWork;
  /** Controllers e hooks de autenticação, para o buildApp registrar as rotas. */
  http: HttpDependencies;
  /** Para de consumir mensagens, esperando as que estão em processamento. */
  stopConsumers(): Promise<void>;
  /** Para o relay do outbox e fecha as conexões (Postgres, RabbitMQ, Redis). Chame depois de fechar o Fastify. */
  close(): Promise<void>;
}

/**
 * Composition root: o único lugar que conhece as implementações concretas e o único que
 * cria recursos compartilhados. Deve ser chamado **uma vez por processo** (em server.ts):
 * o container é o único singleton da aplicação, e cada recurso dentro dele (pool do pg,
 * cliente Redis, conexão RabbitMQ) existe uma vez só porque é criado só aqui, não por um
 * `export const` no módulo. Testes chamam as fábricas (createDatabase...) com a própria config.
 */
export async function createContainer(config: Config): Promise<Container> {
  const pino = createPinoInstance({
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === "development",
    service: "api",
  });
  const logger = new PinoLogger(pino);

  // ---- Postgres ----
  const database = createDatabase({ url: config.POSTGRES_URL });
  await database.ping(); // Postgres fora do ar: falha aqui, no boot

  // ---- Redis ----
  const redis = createRedisClient({ url: config.REDIS_URL });
  // Sem listener de "error", o ioredis imprime "Unhandled error event" fora do nosso log.
  redis.on("error", (err) => logger.error("redis.error", { err }));
  await redis.connect(); // Redis fora do ar: falha aqui, no boot

  // ---- Repositórios e UnitOfWork ----
  const repositories = createRepositories(database.db);
  const unitOfWork = new DrizzleUnitOfWork(database.db);

  // ---- RabbitMQ. O publisher fica pronto para o relay do outbox. ----
  const consumerOptions = {
    prefetch: config.RABBITMQ_PREFETCH,
    maxRetries: config.RABBITMQ_MAX_RETRIES,
    retryDelayMs: config.RABBITMQ_RETRY_DELAY_MS,
  };
  const publisher = new RabbitMqPublisher();
  const clock = new SystemClock();
  const consumers = [
    new RabbitMqConsumer(
      orderPaidBestSellersQueue,
      new OrderPaidBestSellersConsumer(
        new RecordBestSellersOnOrderPaid(
          new RedisBestSellersRanking(redis),
          logger,
        ),
      ),
      consumerOptions,
      logger,
    ),
    new RabbitMqConsumer(
      orderPaymentFailedStockReleaseQueue,
      new OrderPaymentFailedStockReleaseConsumer(
        new ReleaseStockOnPaymentFailed(
          unitOfWork,
          new StockAllocationService(),
          clock,
          logger,
        ),
      ),
      consumerOptions,
      logger,
    ),
  ];
  const rabbit = await connectRabbitMq({
    url: config.RABBITMQ_URL,
    participants: [publisher, ...consumers],
    logger,
  });

  // ---- Relay do outbox: publica o que os casos de uso gravaram em outbox_messages. ----
  const outboxRelay = new OutboxRelay(
    new PublishOutboxBatch(unitOfWork, publisher, clock, logger),
    {
      intervalMs: config.OUTBOX_RELAY_INTERVAL_MS,
      batchSize: config.OUTBOX_RELAY_BATCH_SIZE,
    },
    logger,
  );
  outboxRelay.start();

  // ---- HTTP: casos de uso e controllers sobre os repositórios fora de transação. ----
  const http = createHttpDependencies({
    repositories,
    carts: new RedisCartRepository(redis, config.CART_TTL_SECONDS),
    unitOfWork,
    idGenerator: new UuidIdGenerator(),
    tokens: new JoseTokenGenerator(config.JWT_SECRET, config.JWT_ISSUER),
    hasher: new Argon2Hasher(),
    clock,
    refreshTokenGenerator: new CryptoRefreshTokenGenerator(),
    refreshTokenTtlSeconds: config.REFRESH_TOKEN_TTL_SECONDS,
    secureCookies: config.NODE_ENV === "production",
  });

  return {
    config,
    pino,
    logger,
    repositories,
    unitOfWork,
    http,
    stopConsumers: async () => {
      await Promise.all(consumers.map((c) => c.stop()));
    },
    close: async () => {
      // Ordem: relay (espera o lote em andamento; usa pg e rabbit), pg, rabbit, redis.
      // Depois do app.close: o que as últimas requisições gravaram no outbox ainda sai neste lote
      // ou fica pendente para o próximo boot.
      await outboxRelay.stop();
      await database.close();
      await rabbit.close();
      await redis.quit(); // espera os comandos pendentes e fecha a conexão
    },
  };
}
