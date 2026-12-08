import { loadConfig } from "./config/env";
import { buildApp } from "./app";
import {
  createPinoInstance,
  PinoLogger,
} from "../infrastructure/logging/pino-logger";

async function main(): Promise<void> {
  const config = loadConfig();

  const pino = createPinoInstance({
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === "development",
    service: "api",
  });

  const logger = new PinoLogger(pino);

  const app = await buildApp({ config, pino });

  // Graceful shutdown: para de aceitar conexões novas, termina as em andamento, fecha recursos
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutdown.started", { signal });
    try {
      await app.close(); // depois entram: relay do outbox, pool do pg, redis, rabbitmq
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
