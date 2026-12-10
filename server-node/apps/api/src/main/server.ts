import { loadConfig } from "@/infrastructure/config/env";
import { shutdownTelemetry } from "@/infrastructure/telemetry/telemetry-lifecycle";
import { buildApp } from "./app";
import { createContainer } from "./composition-root";

async function main(): Promise<void> {
  // A env é lida uma única vez, aqui, e entra no container: ninguém mais lê process.env.
  const container = await createContainer(loadConfig());
  const { config, pino, logger, http } = container;

  const app = await buildApp({ config, pino, http });

  // Graceful shutdown: para de aceitar conexões novas, termina as em andamento, fecha recursos
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutdown.started", { signal });
    try {
      // 1. Para de receber requisições e espera as em andamento.
      await app.close();
      // 2. Fecha as conexões (pg, redis). Relay e consumers rodam no worker (main/worker).
      await container.close();
      logger.info("shutdown.completed");
      // 3. Por último: envia os spans, métricas e logs que ainda estão no buffer (inclusive os acima).
      await shutdownTelemetry();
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
