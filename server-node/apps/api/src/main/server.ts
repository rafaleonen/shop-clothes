import { loadConfig } from "@/infrastructure/config/env";
import { buildApp } from "./app";
import {
  createPinoInstance,
  PinoLogger,
} from "@/infrastructure/logging/pino-logger";
import { createRedisClient } from "@/infrastructure/redis/redis-client";
import { RedisBestSellersRanking } from "@/infrastructure/redis/read-models/redis-best-sellers-ranking";
import { RecordBestSellersOnOrderPaid } from "@/application/use-cases/best-sellers/record-best-sellers-on-order-paid.use-case";
import { connectRabbitMq } from "@/infrastructure/messaging/rabbitmq-connection";
import { RabbitMqPublisher } from "@/infrastructure/messaging/rabbitmq-publisher";
import { RabbitMqConsumer } from "@/infrastructure/messaging/rabbitmq-consumer";
import {
  OrderPaidBestSellersConsumer,
  orderPaidBestSellersQueue,
} from "@/infrastructure/messaging/consumers/order-paid-best-sellers.consumer";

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
  // Próximo passo: um composition-root com o RedisCartRepository e os demais casos de uso.

  // RabbitMQ. O publisher fica pronto para o relay do outbox (que entra junto com o Postgres).
  const consumerOptions = {
    prefetch: config.RABBITMQ_PREFETCH,
    maxRetries: config.RABBITMQ_MAX_RETRIES,
    retryDelayMs: config.RABBITMQ_RETRY_DELAY_MS,
  };
  const publisher = new RabbitMqPublisher();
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
  ];
  const rabbit = await connectRabbitMq({
    url: config.RABBITMQ_URL,
    participants: [publisher, ...consumers],
    logger,
  });

  const app = await buildApp({ config, pino });

  // Graceful shutdown: para de aceitar conexões novas, termina as em andamento, fecha recursos
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutdown.started", { signal });
    try {
      // 1. Para de pegar mensagens novas e espera as em processamento (que usam o redis).
      await Promise.all(consumers.map((c) => c.stop()));
      // 2. Para de receber requisições e espera as em andamento.
      await app.close();
      // 3. Fecha as conexões. Depois entram: relay do outbox e pool do pg (antes do rabbit).
      await rabbit.close();
      await redis.quit(); // espera os comandos pendentes e fecha a conexão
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
