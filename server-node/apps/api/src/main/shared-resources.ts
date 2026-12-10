import type { Logger as PinoInstance } from "pino";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import type { Repositories, UnitOfWork } from "@/application/ports/unit-of-work";
import { SystemClock } from "@/infrastructure/clock/system-clock";
import type { Config } from "@/infrastructure/config/env";
import { createPinoInstance, PinoLogger } from "@/infrastructure/logging/pino-logger";
import { createDatabase, type Database } from "@/infrastructure/persistence/client";
import { DrizzleUnitOfWork } from "@/infrastructure/persistence/drizzle-unit-of-work";
import { createRepositories } from "@/infrastructure/persistence/repositories";
import { createRedisClient } from "@/infrastructure/redis/redis-client";
import type { Redis } from "ioredis";

/**
 * O que a api (HTTP) e o worker têm em comum: logger, Postgres, Redis, repositórios e
 * UnitOfWork. Cada processo cria os seus (um pool e um cliente Redis por processo) e fecha no
 * próprio shutdown.
 */
export interface SharedResources {
  pino: PinoInstance;
  logger: Logger;
  clock: Clock;
  /** Para adaptadores de leitura que não passam pela UnitOfWork (ex.: o extrato de estoque). */
  db: Database;
  redis: Redis;
  /** Fora de transação: leituras e escritas de um agregado só. */
  repositories: Repositories;
  /** Várias escritas atômicas (ex.: checkout grava pedido, estoque e outbox juntos). */
  unitOfWork: UnitOfWork;
  /** Fecha o Postgres e o Redis. Chame depois de parar tudo o que os usa. */
  close(): Promise<void>;
}

/**
 * Cria e conecta os recursos compartilhados. Postgres ou Redis fora do ar: falha aqui, no boot.
 * `service` vai em toda linha de log (`api`, `api-worker`).
 */
export async function createSharedResources(
  config: Config,
  service: string,
): Promise<SharedResources> {
  const pino = createPinoInstance({
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === "development",
    service,
  });
  const logger = new PinoLogger(pino);

  const database = createDatabase({
    url: config.POSTGRES_URL,
    lockTimeoutMs: config.POSTGRES_LOCK_TIMEOUT_MS,
  });
  await database.ping();

  const redis = createRedisClient({ url: config.REDIS_URL });
  // Sem listener de "error", o ioredis imprime "Unhandled error event" fora do nosso log.
  redis.on("error", (err) => logger.error("redis.error", { err }));
  await redis.connect();

  return {
    pino,
    logger,
    clock: new SystemClock(),
    db: database.db,
    redis,
    repositories: createRepositories(database.db),
    unitOfWork: new DrizzleUnitOfWork(database.db),
    close: async () => {
      await database.close();
      await redis.quit(); // espera os comandos pendentes e fecha a conexão
    },
  };
}
