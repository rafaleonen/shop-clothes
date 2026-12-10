import { NodeSDK } from "@opentelemetry/sdk-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from "@opentelemetry/semantic-conventions";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { BatchLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { FastifyOtelInstrumentation } from "@fastify/otel";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import { RuntimeNodeInstrumentation } from "@opentelemetry/instrumentation-runtime-node";

export interface TelemetryOptions {
  serviceName: string;
  serviceVersion: string;
  /** Vai em `deployment.environment.name` (development, test, production). */
  environment: string;
  metricExportIntervalMs: number;
}

/** Rotas que não geram trace: probes e a UI de docs só poluiriam o Tempo. */
const IGNORED_PATHS = ["/health", "/docs", "/openapi.json"];
const isIgnoredPath = (url: string | undefined) =>
  url !== undefined && IGNORED_PATHS.some((p) => url === p || url.startsWith(`${p}/`) || url.startsWith(`${p}?`));

/**
 * Monta o SDK do OpenTelemetry: traces, métricas e logs, todos por OTLP/HTTP (protobuf) para o
 * coletor do grafana/otel-lgtm (Tempo, Prometheus/Mimir e Loki). O endpoint vem de
 * OTEL_EXPORTER_OTLP_ENDPOINT (padrão http://localhost:4318), lido pelos próprios exporters.
 *
 * Instrumentações (automáticas, por monkey-patching; por isso o SDK sobe antes do app):
 * - http: span SERVER de cada requisição e a métrica `http.server.request.duration` (RED);
 * - @fastify/otel: spans de rota/hooks e o `http.route` (sem ele a métrica não separa por rota);
 * - pg: um span por query (com o SQL, sem os parâmetros) e as métricas do pool de conexões;
 * - ioredis: um span por comando;
 * - pino: `trace_id`/`span_id` em toda linha logada dentro de um span, e envio dos logs ao Loki;
 * - runtime-node: event loop, GC e heap (para comparar as stacks no k6).
 *
 * Fora daqui, feito à mão: RabbitMQ (infrastructure/messaging/messaging-telemetry.ts), por
 * causa do outbox.
 */
export function createTelemetrySdk(options: TelemetryOptions): NodeSDK {
  return new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: options.serviceName,
      [ATTR_SERVICE_VERSION]: options.serviceVersion,
      // Atributos ainda "incubating" na semconv: como texto.
      "service.namespace": "shop-clothes",
      "deployment.environment.name": options.environment,
    }),
    spanProcessors: [
      new BatchSpanProcessor({ exporter: new OTLPTraceExporter() }),
    ],
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: options.metricExportIntervalMs,
      }),
    ],
    logRecordProcessors: [
      new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() }),
    ],
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => isIgnoredPath(req.url),
      }),
      new FastifyOtelInstrumentation({
        registerOnInitialization: true, // pendura o plugin em toda instância Fastify criada
        ignorePaths: ({ url }) => isIgnoredPath(url),
        requestHook: (span, request) => {
          // Liga o trace ao x-request-id (o mesmo que aparece nos logs do Fastify).
          span.setAttribute("http.request.id", request.id);
        },
      }),
      new PgInstrumentation({
        // Só queries dentro de um trace (requisição, mensagem). Sem isso, o polling do relay do
        // outbox (um SELECT ... FOR UPDATE por segundo) viraria um trace novo a cada segundo.
        requireParentSpan: true,
        // Sem span por "pegar conexão do pool": ruído. As métricas do pool continuam.
        ignoreConnectSpans: true,
      }),
      new IORedisInstrumentation(),
      new PinoInstrumentation(), // campos trace_id, span_id, trace_flags
      new RuntimeNodeInstrumentation(),
    ],
  });
}
