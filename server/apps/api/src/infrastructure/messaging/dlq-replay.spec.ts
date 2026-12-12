import type { GetMessage } from "amqplib";
import { describe, expect, it } from "vitest";
import {
  deadLetterRoutingKeyOf,
  summarizeDeadLetter,
  toReplayPublishOptions,
} from "./dlq-replay";

const QUEUE = "api.payment";

/** Uma mensagem como o `channel.get` devolve da DLQ (routing key do envelope = nome da DLQ). */
const dead = (headers: Record<string, unknown>): GetMessage =>
  ({
    content: Buffer.from("{}"),
    fields: { deliveryTag: 1, redelivered: false, exchange: "orders.dlx", routingKey: `${QUEUE}.dlq`, messageCount: 0 },
    properties: {
      messageId: "event-1",
      type: "order.created",
      contentType: "application/json",
      appId: "api",
      timestamp: 1_765_206_000,
      headers,
    },
  }) as unknown as GetMessage;

const death = (queue: string, routingKey: string, reason = "rejected") => ({
  queue,
  reason,
  exchange: "orders",
  count: 1,
  "routing-keys": [routingKey],
  time: { "!": "timestamp", value: 1_765_206_060 },
});

describe("deadLetterRoutingKeyOf", () => {
  it("passou pelo retry: o x-original-routing-key", () => {
    const msg = dead({
      "x-original-routing-key": "order.created",
      "x-death": [death(QUEUE, QUEUE)], // depois do retry, a key na fila já era o nome dela
    });

    expect(deadLetterRoutingKeyOf(msg, QUEUE)).toBe("order.created");
  });

  it("foi direto para a DLQ (sem retry): o x-death da fila principal", () => {
    const msg = dead({ "x-death": [death("outra.fila", "x"), death(QUEUE, "order.created")] });

    expect(deadLetterRoutingKeyOf(msg, QUEUE)).toBe("order.created");
  });

  it("sem header nem x-death da fila: null", () => {
    expect(deadLetterRoutingKeyOf(dead({ "x-death": [death("outra.fila", "x")] }), QUEUE)).toBeNull();
    expect(deadLetterRoutingKeyOf(dead({}), QUEUE)).toBeNull();
  });
});

describe("summarizeDeadLetter", () => {
  it("resume id, key original, agregado, motivo, tentativas e quando caiu", () => {
    const msg = dead({
      "aggregate-id": "order-1",
      "x-retry-count": 5,
      "x-original-routing-key": "order.created",
      "x-death": [death(QUEUE, QUEUE)],
    });

    expect(summarizeDeadLetter(msg, QUEUE)).toEqual({
      messageId: "event-1",
      routingKey: "order.created",
      aggregateId: "order-1",
      reason: "rejected",
      retries: 5,
      deadLetteredAt: new Date(1_765_206_060 * 1000).toISOString(),
    });
  });

  it("sem headers: tudo nulo, 0 tentativas", () => {
    expect(summarizeDeadLetter(dead({}), QUEUE)).toMatchObject({
      routingKey: null,
      aggregateId: null,
      reason: null,
      retries: 0,
      deadLetteredAt: null,
    });
  });
});

describe("toReplayPublishOptions", () => {
  it("copia as propriedades, zera o retry, tira os headers de dead-letter e grava a key original", () => {
    const msg = dead({
      "aggregate-id": "order-1",
      traceparent: "00-trace-span-01",
      "x-retry-count": 5,
      "x-death": [death(QUEUE, QUEUE)],
      "x-first-death-queue": QUEUE,
      "x-first-death-reason": "rejected",
      "x-last-death-queue": QUEUE,
    });

    expect(toReplayPublishOptions(msg, "order.created")).toEqual({
      messageId: "event-1",
      type: "order.created",
      contentType: "application/json",
      appId: "api",
      timestamp: 1_765_206_000,
      persistent: true,
      headers: {
        "aggregate-id": "order-1",
        traceparent: "00-trace-span-01",
        "x-original-routing-key": "order.created",
      },
    });
  });
});
