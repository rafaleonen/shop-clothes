/**
 * Sobe o SDK do OpenTelemetry. Chamado no topo dos arquivos carregados por `node --import`
 * (`main/instrumentation.ts` da api, `main/worker/instrumentation.ts` do worker), ANTES do app:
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
 *
 * Um `serviceName` por processo: no Tempo, as requisições aparecem em `api` e o relay e os
 * consumers em `api-worker`, ligados pelo traceparent que atravessa o outbox.
 */
import { register } from "import-in-the-middle/register-hooks.mjs";
import { loadTelemetryConfig } from "@/infrastructure/config/env";
import { createTelemetrySdk } from "@/infrastructure/telemetry/otel-sdk";
import { setTelemetryShutdown } from "@/infrastructure/telemetry/telemetry-lifecycle";

export function startTelemetry(serviceName: string): void {
  const config = loadTelemetryConfig();
  if (config.OTEL_SDK_DISABLED) return;

  // Só os pacotes que o NOSSO código ESM importa e que têm instrumentação. Os que chegam por
  // `require` (ex.: o `http` dentro do Fastify) já são pegos sem hook. Instrumentou um pacote
  // novo importado com `import`? Inclua aqui, senão ele não é instrumentado.
  register({ include: ["pino", "ioredis", "pg"] });

  const sdk = createTelemetrySdk({
    serviceName,
    serviceVersion: "0.1.0",
    environment: config.NODE_ENV,
    metricExportIntervalMs: config.OTEL_METRIC_EXPORT_INTERVAL,
  });
  sdk.start();

  // O entrypoint (server.ts / worker.ts) chama no fim do graceful shutdown: envia o que ainda
  // está no buffer.
  setTelemetryShutdown(() => sdk.shutdown());
}
