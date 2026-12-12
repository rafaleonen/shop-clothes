import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import type { OutboundMessage } from "@/application/ports/event-publisher";
import { InvalidMessageError } from "./incoming-message";
import { ConsumerTelemetry, tracePublish } from "./messaging-telemetry";

// traceparent = versão - trace id - span id do pai - flags
const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const REQUEST_SPAN_ID = "00f067aa0ba902b7";
const TRACEPARENT = `00-${TRACE_ID}-${REQUEST_SPAN_ID}-01`;

const exporter = new InMemorySpanExporter();
const contextManager = new AsyncLocalStorageContextManager();

beforeAll(() => {
  // SDK mínimo, em memória: o código de produção só usa a API global do OpenTelemetry.
  context.setGlobalContextManager(contextManager.enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(
    new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter })],
    }),
  );
});

afterAll(() => {
  trace.disable();
  propagation.disable();
  context.disable();
});

beforeEach(() => exporter.reset());

const outbound = (headers: Record<string, string> = {}): OutboundMessage => ({
  messageId: "event-1",
  routingKey: "order.paid",
  aggregateId: "order-1",
  occurredAt: new Date("2026-12-08T15:00:00Z"),
  payload: {},
  headers,
});

const consumed = (headers: Record<string, unknown>) => ({
  messageId: "event-1",
  routingKey: "order.paid",
  headers,
  retryCount: 2,
});

describe("tracePublish", () => {
  it("o span de publicação é filho do traceparent gravado no outbox", async () => {
    await tracePublish(outbound({ traceparent: TRACEPARENT }), () =>
      Promise.resolve(),
    );

    const [span] = exporter.getFinishedSpans();
    expect(span).toMatchObject({
      name: "publish order.paid",
      kind: SpanKind.PRODUCER,
      parentSpanContext: { traceId: TRACE_ID, spanId: REQUEST_SPAN_ID },
      attributes: {
        "messaging.system": "rabbitmq",
        "messaging.destination.name": "orders",
        "messaging.rabbitmq.destination.routing_key": "order.paid",
        "messaging.message.id": "event-1",
      },
    });
  });

  it("a mensagem sai com o traceparent do span de publicação, mantendo os outros headers", async () => {
    let sent: Record<string, string> = {};
    await tracePublish(
      outbound({ traceparent: TRACEPARENT, "x-extra": "1" }),
      (headers) => {
        sent = headers;
        return Promise.resolve();
      },
    );

    const span = exporter.getFinishedSpans()[0]!;
    expect(sent).toEqual({
      traceparent: `00-${TRACE_ID}-${span.spanContext().spanId}-01`,
      "x-extra": "1",
    });
  });

  it("sem traceparent no outbox, começa um trace novo", async () => {
    await tracePublish(outbound(), () => Promise.resolve());

    expect(exporter.getFinishedSpans()[0]!.parentSpanContext).toBeUndefined();
  });

  it("falha na publicação: span com erro e a exceção sobe", async () => {
    await expect(
      tracePublish(outbound(), () => Promise.reject(new Error("sem canal"))),
    ).rejects.toThrow("sem canal");

    expect(exporter.getFinishedSpans()[0]!.status).toEqual({
      code: SpanStatusCode.ERROR,
      message: "sem canal",
    });
  });
});

describe("ConsumerTelemetry", () => {
  const telemetry = () => new ConsumerTelemetry("api.best-sellers");

  it("processa dentro de um span CONSUMER filho do traceparent da mensagem", async () => {
    let activeTraceId: string | undefined;
    await telemetry().process(consumed({ traceparent: TRACEPARENT }), () => {
      activeTraceId = trace.getActiveSpan()?.spanContext().traceId;
      return Promise.resolve({ outcome: "ack" });
    });

    const [span] = exporter.getFinishedSpans();
    // O span está ativo durante o processamento: logs e spans do Redis saem no mesmo trace.
    expect(activeTraceId).toBe(TRACE_ID);
    expect(span).toMatchObject({
      name: "process api.best-sellers",
      kind: SpanKind.CONSUMER,
      parentSpanContext: { traceId: TRACE_ID, spanId: REQUEST_SPAN_ID },
      status: { code: SpanStatusCode.UNSET },
      attributes: {
        "messaging.destination.name": "api.best-sellers",
        "messaging.rabbitmq.retry_count": 2,
        "messaging.outcome": "ack",
      },
    });
  });

  it("aceita o traceparent como Buffer (headers AMQP vindos de outro publicador)", async () => {
    await telemetry().process(
      consumed({ traceparent: Buffer.from(TRACEPARENT) }),
      () => Promise.resolve({ outcome: "ack" }),
    );

    expect(exporter.getFinishedSpans()[0]!.spanContext().traceId).toBe(
      TRACE_ID,
    );
  });

  it("falha do handler: span com erro e o desfecho decidido (DLQ)", async () => {
    await telemetry().process(consumed({}), () =>
      Promise.resolve({
        outcome: "dead_letter",
        error: new InvalidMessageError("payload inválido"),
      }),
    );

    const span = exporter.getFinishedSpans()[0]!;
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.attributes["messaging.outcome"]).toBe("dead_letter");
    expect(span.events.map((e) => e.name)).toContain("exception");
  });

  it("exceção inesperada: fecha o span como unsettled e repassa", async () => {
    await expect(
      telemetry().process(consumed({}), () =>
        Promise.reject(new Error("bug")),
      ),
    ).rejects.toThrow("bug");

    expect(exporter.getFinishedSpans()[0]!.attributes).toMatchObject({
      "messaging.outcome": "unsettled",
    });
  });
});
