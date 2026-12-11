/**
 * Gera `contracts/openapi.yaml` a partir das rotas (schemas Zod → @fastify/swagger), sem subir
 * Postgres, Redis nem RabbitMQ: o app é montado com os adaptadores reais, mas o pool do `pg` e o
 * ioredis só conectam na primeira query/comando, e nenhuma acontece aqui.
 *
 *   pnpm openapi:export          grava o arquivo
 *   pnpm openapi:export --check  só confere: sai com 1 se o arquivo estiver desatualizado
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pino from "pino";
import { SystemClock } from "@/infrastructure/clock/system-clock";
import { loadConfig } from "@/infrastructure/config/env";
import { Argon2Hasher } from "@/infrastructure/crypto/argon2-hasher";
import { CryptoRefreshTokenGenerator } from "@/infrastructure/crypto/crypto-refresh-token-generator";
import { JoseTokenGenerator } from "@/infrastructure/crypto/jose-token-generator";
import { UuidIdGenerator } from "@/infrastructure/crypto/uuid-id-generator";
import { createDatabase } from "@/infrastructure/persistence/client";
import { DrizzleUnitOfWork } from "@/infrastructure/persistence/drizzle-unit-of-work";
import { createRepositories } from "@/infrastructure/persistence/repositories";
import { DrizzleOrderStatusHistoryReader } from "@/infrastructure/persistence/repositories/drizzle-order-status-history.reader";
import { DrizzleStockMovementReader } from "@/infrastructure/persistence/repositories/drizzle-stock-movement.reader";
import { DrizzleStockOverviewReader } from "@/infrastructure/persistence/repositories/drizzle-stock-overview.reader";
import { createRedisClient } from "@/infrastructure/redis/redis-client";
import { RedisCartRepository } from "@/infrastructure/redis/repositories/redis-cart.repository";
import { createS3Client } from "@/infrastructure/s3/s3-client";
import { S3Store } from "@/infrastructure/s3/s3-store";
import { buildApp } from "./app";
import { PinoLogger } from "@/infrastructure/logging/pino-logger";
import { createHttpDependencies } from "./http-dependencies";

/** contracts/openapi.yaml, a partir de server-node/apps/api/src/main. */
const OUTPUT = join(import.meta.dirname, "../../../../../contracts/openapi.yaml");

async function main() {
  const check = process.argv.includes("--check");
  const config = loadConfig({ ...process.env, LOG_LEVEL: "silent" });
  const database = createDatabase({ url: config.POSTGRES_URL });
  const redis = createRedisClient({ url: config.REDIS_URL });
  const s3 = createS3Client({ region: config.S3_REGION, endpoint: config.S3_ENDPOINT });

  const silent = pino({ level: "silent" });
  const app = await buildApp({
    config,
    pino: silent,
    http: createHttpDependencies({
      repositories: createRepositories(database.db),
      carts: new RedisCartRepository(redis, config.CART_TTL_SECONDS),
      stockMovements: new DrizzleStockMovementReader(database.db),
      stockOverview: new DrizzleStockOverviewReader(database.db),
      orderStatusHistory: new DrizzleOrderStatusHistoryReader(database.db),
      unitOfWork: new DrizzleUnitOfWork(database.db),
      idGenerator: new UuidIdGenerator(),
      store: new S3Store({ client: s3, bucket: config.S3_BUCKET, publicBaseUrl: config.S3_PUBLIC_URL }),
      productImageMaxBytes: config.PRODUCT_IMAGE_MAX_BYTES,
      tokens: new JoseTokenGenerator(config.JWT_SECRET, config.JWT_ISSUER),
      hasher: new Argon2Hasher(),
      clock: new SystemClock(),
      logger: new PinoLogger(silent),
      refreshTokenGenerator: new CryptoRefreshTokenGenerator(),
      refreshTokenTtlSeconds: config.REFRESH_TOKEN_TTL_SECONDS,
      secureCookies: false,
    }),
  });

  try {
    await app.ready();
    const yaml = app.swagger({ yaml: true });

    if (check) {
      const current = await readFile(OUTPUT, "utf8").catch(() => "");
      if (current !== yaml) {
        process.stderr.write(`${OUTPUT} está desatualizado: rode \`pnpm openapi:export\`.\n`);
        process.exitCode = 1;
      }
      return;
    }

    await writeFile(OUTPUT, yaml);
    process.stdout.write(`OpenAPI gravado em ${OUTPUT}\n`);
  } finally {
    await app.close();
    redis.disconnect();
    s3.destroy();
    await database.close();
  }
}

await main();
