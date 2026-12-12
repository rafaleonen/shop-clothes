import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { context, propagation, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { TracerProvider } from "@opentelemetry/sdk-trace";
import { contextFromHeaders, currentTraceHeaders } from "./trace-context";

const TRACEPARENT = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

describe("trace-context", () => {
  beforeAll(() => {
    context.setGlobalContextManager(
      new AsyncLocalStorageContextManager().enable(),
    );
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());
    trace.setGlobalTracerProvider(new TracerProvider());
  });

  afterAll(() => {
    trace.disable();
    propagation.disable();
    context.disable();
  });

  it("sem span ativo não há o que propagar", () => {
    expect(currentTraceHeaders()).toEqual({});
  });

  it("com span ativo devolve o traceparent dele (o que o outbox grava)", () => {
    const tracer = trace.getTracer("test");
    tracer.startActiveSpan("request", (span) => {
      const { traceId, spanId } = span.spanContext();
      expect(currentTraceHeaders()).toEqual({
        traceparent: `00-${traceId}-${spanId}-01`,
      });
      span.end();
    });
  });

  it("extrai o contexto dos headers (string ou Buffer) e ignora o resto", () => {
    for (const traceparent of [TRACEPARENT, Buffer.from(TRACEPARENT)]) {
      const extracted = trace.getSpanContext(
        contextFromHeaders({ traceparent, "x-retry-count": 1 }),
      );
      expect(extracted).toMatchObject({
        traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
        spanId: "00f067aa0ba902b7",
        isRemote: true,
      });
    }
  });

  it("header inválido ou ausente: contexto vazio", () => {
    expect(
      trace.getSpanContext(contextFromHeaders({ traceparent: "lixo" })),
    ).toBeUndefined();
    expect(trace.getSpanContext(contextFromHeaders(undefined))).toBeUndefined();
  });
});
