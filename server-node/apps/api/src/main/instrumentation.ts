/**
 * Telemetria primeiro: este arquivo roda ANTES do app, via `node --import`.
 *
 *   tsx  --import ./src/main/instrumentation.ts src/main/server.ts     (dev)
 *   node --import ./dist/instrumentation.js     dist/server.js         (build)
 *
 * As instrumentações automáticas funcionam trocando funções dos módulos (http, pino, ioredis)
 * no momento em que eles são carregados. Se o app carregar antes do SDK, nada é instrumentado.
 * Como o projeto é ESM, também é preciso o hook do import-in-the-middle, registrado aqui antes
 * de qualquer import do app: um `import` ESM não passa pelo `require`, que é onde as
 * instrumentações se penduram por padrão. Usa `module.registerHooks` (síncrono, Node >= 26),
 * que substitui o `module.register` depreciado.
 */
import { register } from "import-in-the-middle/register-hooks.mjs";
import { loadTelemetryConfig } from "@/infrastructure/config/env";
import { createTelemetrySdk } from "@/infrastructure/telemetry/otel-sdk";
import { setTelemetryShutdown } from "@/infrastructure/telemetry/telemetry-lifecycle";

const config = loadTelemetryConfig();

if (!config.OTEL_SDK_DISABLED) {
  // Só os pacotes que o NOSSO código ESM importa e que têm instrumentação. Os que chegam por
  // `require` (ex.: o `http` dentro do Fastify) já são pegos sem hook. Instrumentou um pacote
  // novo importado com `import`? Inclua aqui, senão ele não é instrumentado.
  register({ include: ["pino", "ioredis", "pg"] });

  const sdk = createTelemetrySdk({
    serviceName: "api",
    serviceVersion: "0.1.0",
    environment: config.NODE_ENV,
    metricExportIntervalMs: config.OTEL_METRIC_EXPORT_INTERVAL,
  });
  sdk.start();

  // O server.ts chama no fim do graceful shutdown: envia o que ainda está no buffer.
  setTelemetryShutdown(() => sdk.shutdown());
}
