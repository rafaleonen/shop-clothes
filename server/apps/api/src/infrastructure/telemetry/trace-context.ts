import {
  context,
  propagation,
  ROOT_CONTEXT,
  type Context,
  type TextMapGetter,
} from "@opentelemetry/api";

/**
 * Ponte entre o contexto de trace (em memória, por async context) e headers de texto
 * (`traceparent`, `tracestate`, `baggage`). É assim que o trace atravessa fronteiras que a
 * auto-instrumentação não enxerga: o outbox no Postgres e as mensagens do RabbitMQ.
 *
 * Sem SDK registrado (testes unitários, OTEL_SDK_DISABLED), o propagador é no-op: `inject`
 * devolve `{}` e `extract` devolve o contexto vazio. Nada quebra.
 */

/** Headers W3C do span ativo agora (vazio se não há span ou se o SDK está desligado). */
export function currentTraceHeaders(): Record<string, string> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier;
}

/**
 * Contexto de trace contido nos headers (de uma mensagem, de uma linha do outbox).
 * Parte do ROOT_CONTEXT de propósito: o pai é quem está nos headers, não o que estiver
 * ativo por acaso (ex.: o loop do relay).
 */
export function contextFromHeaders(
  headers: Readonly<Record<string, unknown>> | undefined,
): Context {
  return propagation.extract(ROOT_CONTEXT, headers ?? {}, headerGetter);
}

/** Headers AMQP podem chegar como Buffer (vindos de outro publicador); o propagador quer string. */
const headerGetter: TextMapGetter<Readonly<Record<string, unknown>>> = {
  keys: (carrier) => Object.keys(carrier),
  get: (carrier, key) => {
    const value = carrier[key];
    if (typeof value === "string") return value;
    if (Buffer.isBuffer(value)) return value.toString("utf8");
    return undefined;
  },
};
