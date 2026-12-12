import type { Logger as PinoInstance } from "pino";
import type { Logger } from "@/application/ports/logger";
import type { Repositories, UnitOfWork } from "@/application/ports/unit-of-work";
import type { Config } from "@/infrastructure/config/env";
import { Argon2Hasher } from "@/infrastructure/crypto/argon2-hasher";
import { CryptoRefreshTokenGenerator } from "@/infrastructure/crypto/crypto-refresh-token-generator";
import { JoseTokenGenerator } from "@/infrastructure/crypto/jose-token-generator";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import { DrizzleOrderStatusHistoryReader } from "@/infrastructure/persistence/repositories/drizzle-order-status-history.reader";
import { DrizzleStockMovementReader } from "@/infrastructure/persistence/repositories/drizzle-stock-movement.reader";
import { DrizzleStockOverviewReader } from "@/infrastructure/persistence/repositories/drizzle-stock-overview.reader";
import { RedisCartRepository } from "@/infrastructure/redis/repositories/redis-cart.repository";
import { createS3Client } from "@/infrastructure/s3/s3-client";
import { S3Store } from "@/infrastructure/s3/s3-store";
import { OtelOrderMetrics } from "@/infrastructure/telemetry/otel-order-metrics";
import { createHttpDependencies, type HttpDependencies } from "./http-dependencies";
import { createSharedResources } from "./shared-resources";

/**
 * Tudo o que a api (HTTP) precisa, já montado. Os campos são tipados pelas **portas**
 * (Repositories, Logger...), não pelas classes concretas: quem consome o container
 * não sabe que por trás tem Drizzle, Pino ou Redis (inversão de dependência).
 */
export interface Container {
  config: Config;
  pino: PinoInstance; // o Fastify precisa da instância do pino, não da porta
  logger: Logger;
  repositories: Repositories;
  unitOfWork: UnitOfWork;
  /** Controllers e hooks de autenticação, para o buildApp registrar as rotas. */
  http: HttpDependencies;
  /** Fecha as conexões (Postgres, Redis, S3). Chame depois de fechar o Fastify. */
  close(): Promise<void>;
}

/**
 * Composition root da api (HTTP): o único lugar que conhece as implementações concretas.
 * Chamado **uma vez por processo** (em server.ts): o container é o único singleton da
 * aplicação, e cada recurso dentro dele existe uma vez só porque é criado só aqui.
 *
 * A api não fala com o RabbitMQ: os casos de uso gravam os eventos no outbox (na transação do
 * agregado) e quem publica é o relay, no worker (`main/worker`). O que roda em segundo plano
 * (relay, consumers, retenção) fica lá, para escalar e reiniciar separado do HTTP.
 */
export async function createContainer(config: Config): Promise<Container> {
  const shared = await createSharedResources(config, "api");
  const { pino, logger, clock, db, redis, repositories, unitOfWork } = shared;

  // O cliente do S3 não abre conexão no boot: a primeira é no primeiro upload.
  const s3 = createS3Client({
    region: config.S3_REGION,
    endpoint: config.S3_ENDPOINT,
    credentials: {
      accessKeyId: config.S3_ACCESS_KEY_ID,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY,
    },
  });

  const http = createHttpDependencies({
    repositories,
    carts: new RedisCartRepository(redis, config.CART_TTL_SECONDS),
    stockMovements: new DrizzleStockMovementReader(db),
    stockOverview: new DrizzleStockOverviewReader(db),
    orderStatusHistory: new DrizzleOrderStatusHistoryReader(db),
    unitOfWork,
    idGenerator: new UuidIdGenerator(),
    store: new S3Store({ client: s3, bucket: config.S3_BUCKET, publicBaseUrl: config.S3_PUBLIC_URL }),
    productImageMaxBytes: config.PRODUCT_IMAGE_MAX_BYTES,
    tokens: new JoseTokenGenerator(config.JWT_SECRET, config.JWT_ISSUER),
    hasher: new Argon2Hasher(),
    clock,
    logger,
    orderMetrics: new OtelOrderMetrics(),
    refreshTokenGenerator: new CryptoRefreshTokenGenerator(),
    refreshTokenTtlSeconds: config.REFRESH_TOKEN_TTL_SECONDS,
    secureCookies: config.NODE_ENV === "production",
  });

  const close = async () => {
    s3.destroy();
    await shared.close();
  };

  return { config, pino, logger, repositories, unitOfWork, http, close };
}
