import {
  context,
  metrics,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Histogram,
  type Span,
} from "@opentelemetry/api";
import type { OutboundMessage } from "@/application/ports/event-publisher";
import {
  contextFromHeaders,
  currentTraceHeaders,
} from "@/infrastructure/telemetry/trace-context";
import { Exchanges } from "./topology";

/**
 * Traces e métricas do RabbitMQ, feitos à mão (sem @opentelemetry/instrumentation-amqplib).
 *
 * Por quê: com o outbox, quem publica é o relay, num loop sem relação com a requisição que
 * gerou o evento. A instrumentação automática usaria o contexto ativo na hora do publish (nenhum)
 * e o trace quebraria ali. Aqui o pai do span de publicação é o `traceparent` gravado no outbox,
 * então o trace segue inteiro: requisição → outbox → publish → fila → consumer.
 *
 * Os nomes de atributos seguem as convenções semânticas de messaging do OpenTelemetry
 * (ainda "incubating", por isso como texto e não importados do pacote de semconv).
 */

const SCOPE = "shop-clothes.api.messaging";
const SYSTEM = "rabbitmq";

/**
 * Span PRODUCER filho do contexto salvo nos headers da mensagem. `publish` recebe os headers
 * que devem ir na mensagem: os originais com o `traceparent` trocado pelo deste span, para o
 * consumer ficar pendurado na publicação.
 */
export async function tracePublish(
  message: OutboundMessage,
  publish: (headers: Record<string, string>) => Promise<void>,
): Promise<void> {
  const tracer = trace.getTracer(SCOPE);
  const parent = contextFromHeaders(message.headers);

  await tracer.startActiveSpan(
    `publish ${message.routingKey}`,
    {
      kind: SpanKind.PRODUCER,
      attributes: {
        "messaging.system": SYSTEM,
        "messaging.operation.type": "send",
        "messaging.operation.name": "publish",
        "messaging.destination.name": Exchanges.Orders,
        "messaging.rabbitmq.destination.routing_key": message.routingKey,
        "messaging.message.id": message.messageId,
      },
    },
    parent,
    async (span) => {
      try {
        await publish({ ...message.headers, ...currentTraceHeaders() });
      } catch (err) {
        recordError(span, err);
        throw err;
      } finally {
        span.end();
      }
    },
  );
}

/** Como terminou o processamento de uma mensagem. */
export type ProcessOutcome =
  | "ack"
  | "retry"
  | "dead_letter"
  /** O canal caiu antes do ack/nack: a mensagem volta sozinha. */
  | "unsettled";

export interface ProcessResult {
  outcome: ProcessOutcome;
  /** Erro do handler, se houve (vira `error.type` na métrica e exceção no span). */
  error?: unknown;
}

export interface ConsumedMessageInfo {
  messageId: unknown;
  routingKey: string;
  headers: Readonly<Record<string, unknown>> | undefined;
  retryCount: number;
}

/**
 * Telemetria de um consumer (uma fila): span CONSUMER por entrega e o histograma
 * `messaging.process.duration`, que dá o RED por consumer (taxa = contagem, erros = `error.type`,
 * duração = buckets). Crie uma instância por fila, depois do SDK iniciado.
 */
export class ConsumerTelemetry {
  private readonly duration: Histogram;

  constructor(private readonly queue: string) {
    this.duration = metrics.getMeter(SCOPE).createHistogram(
      "messaging.process.duration",
      {
        description: "Duração do processamento de uma mensagem, do recebimento ao ack/nack.",
        unit: "s",
        advice: {
          explicitBucketBoundaries: [
            0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
          ],
        },
      },
    );
  }

  /**
   * Roda `process` com o span ativo (logs dentro dele saem com trace_id). O pai é o
   * `traceparent` da mensagem: cada nova tentativa (retry) vira um span irmão, no mesmo trace.
   */
  async process(
    message: ConsumedMessageInfo,
    process: () => Promise<ProcessResult>,
  ): Promise<void> {
    const tracer = trace.getTracer(SCOPE);
    const parent = contextFromHeaders(message.headers);
    const startedAt = performance.now();

    const span = tracer.startSpan(
      `process ${this.queue}`,
      {
        kind: SpanKind.CONSUMER,
        attributes: {
          "messaging.system": SYSTEM,
          "messaging.operation.type": "process",
          "messaging.operation.name": "process",
          "messaging.destination.name": this.queue,
          "messaging.rabbitmq.destination.routing_key": message.routingKey,
          ...(typeof message.messageId === "string"
            ? { "messaging.message.id": message.messageId }
            : {}),
          "messaging.rabbitmq.retry_count": message.retryCount,
        },
      },
      parent,
    );

    let result: ProcessResult = { outcome: "unsettled" };
    try {
      result = await context.with(trace.setSpan(parent, span), process);
    } catch (err) {
      result = { outcome: "unsettled", error: err };
      throw err;
    } finally {
      const errorType =
        result.error === undefined ? undefined : errorTypeOf(result.error);
      span.setAttribute("messaging.outcome", result.outcome);
      if (result.error !== undefined) recordError(span, result.error);
      span.end();

      const attributes: Attributes = {
        "messaging.system": SYSTEM,
        "messaging.operation.name": "process",
        "messaging.destination.name": this.queue,
        "messaging.outcome": result.outcome,
        ...(errorType ? { "error.type": errorType } : {}),
      };
      this.duration.record((performance.now() - startedAt) / 1000, attributes);
    }
  }
}

function recordError(span: Span, err: unknown): void {
  if (err instanceof Error) span.recordException(err);
  span.setStatus({
    code: SpanStatusCode.ERROR,
    message: err instanceof Error ? err.message : String(err),
  });
}

/** Valor de baixa cardinalidade para `error.type`: o nome da classe do erro. */
function errorTypeOf(err: unknown): string {
  return err instanceof Error ? err.name : "_OTHER";
}
