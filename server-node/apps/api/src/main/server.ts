import { loadConfig } from "@/infrastructure/config/env";
import { buildApp } from "./app";
import {
  createPinoInstance,
  PinoLogger,
} from "@/infrastructure/logging/pino-logger";
import { createRedisClient } from "@/infrastructure/redis/redis-client";

async function main(): Promise<void> {
  const config = loadConfig();

  const pino = createPinoInstance({
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === "development",
    service: "api",
  });

  const logger = new PinoLogger(pino);

  const redis = createRedisClient({ url: config.REDIS_URL });
  // Sem listener de "error", o ioredis imprime "Unhandled error event" fora do nosso log.
  redis.on("error", (err) => logger.error("redis.error", { err }));
  await redis.connect(); // Redis fora do ar: falha aqui, no boot
  // Próximo passo: o composition-root cria new RedisCartRepository(redis, config.CART_TTL_SECONDS)
  // e new RedisBestSellersRanking(redis).
  // TO DO (RabbitMQ): conectar ao broker e iniciar o OrderPaidBestSellersConsumer
  // (fila api.best-sellers ← order.paid); no shutdown, parar o consumer antes do redis.quit().

  const app = await buildApp({ config, pino });

  // Graceful shutdown: para de aceitar conexões novas, termina as em andamento, fecha recursos
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutdown.started", { signal });
    try {
      await app.close(); // primeiro para de receber requisições, que ainda usam o redis
      await redis.quit(); // espera os comandos pendentes e fecha a conexão
      // depois entram: relay do outbox, pool do pg, rabbitmq
      logger.info("shutdown.completed");
      process.exit(0);
    } catch (err) {
      logger.error("shutdown.failed", { err });
      process.exit(1);
    }
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  process.on("unhandledRejection", (reason) => {
    logger.error("unhandled_rejection", { reason });
    process.exit(1);
  });

  await app.listen({ host: config.HOST, port: config.PORT }); // o Fastify já loga "Server listening"
  logger.info("docs.available", {
    url: `http://localhost:${config.PORT}/docs`,
  });
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console -- aqui o logger pode nem existir ainda
  console.error("Falha ao iniciar", err);
  process.exit(1);
});
