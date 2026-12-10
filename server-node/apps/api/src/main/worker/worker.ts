import { loadConfig } from "@/infrastructure/config/env";
import { shutdownTelemetry } from "@/infrastructure/telemetry/telemetry-lifecycle";
import { createWorker } from "./composition-root";

/**
 * Entrypoint do worker (relay do outbox, consumers do RabbitMQ, retenção). Mesma imagem da api,
 * outro comando:
 *
 *   tsx  --import ./src/main/worker/instrumentation.ts src/main/worker/worker.ts   (dev)
 *   node --import ./dist/worker-instrumentation.js     dist/worker.js              (build)
 *
 * Sem HTTP: não escuta porta nenhuma.
 */
async function main(): Promise<void> {
  // A env é lida uma única vez, aqui: ninguém mais lê process.env.
  const worker = await createWorker(loadConfig());
  const { logger } = worker;

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutdown.started", { signal });
    try {
      await worker.stop();
      logger.info("shutdown.completed");
      // Por último: envia os spans, métricas e logs que ainda estão no buffer.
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

  logger.info("worker.started");
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console -- aqui o logger pode nem existir ainda
  console.error("Falha ao iniciar o worker", err);
  process.exit(1);
});
