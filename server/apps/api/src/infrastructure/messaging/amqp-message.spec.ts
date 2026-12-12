import { describe, expect, it } from "vitest";
import type { ConsumeMessage } from "amqplib";
import { expectLeft, expectRight } from "@test/helpers/either";
import {
  decideOnFailure,
  retryCountOf,
  toIncomingMessage,
  toPublishArgs,
  originalRoutingKeyOf,
  toRetryPublishOptions,
} from "./amqp-message";
import { InvalidMessageError } from "./incoming-message";

const OCCURRED_AT = new Date("2026-12-08T15:00:00.500Z");

/** Monta uma ConsumeMessage como o amqplib entrega. */
const consumeMessage = (
  override: {
    content?: string;
    messageId?: unknown;
    headers?: Record<string, unknown>;
    routingKey?: string;
  } = {},
): ConsumeMessage =>
  ({
    content: Buffer.from(override.content ?? '{"paidAt":"x"}'),
    fields: {
      deliveryTag: 1,
      redelivered: false,
      exchange: "orders",
      routingKey: override.routingKey ?? "order.paid",
      consumerTag: "ctag",
    },
    properties: {
      messageId: "messageId" in override ? override.messageId : "event-1",
      headers: override.headers ?? { "aggregate-id": "order-1" },
      type: "order.paid",
      timestamp: 1_765_206_000,
      contentType: "application/json",
      appId: "api",
    },
  }) as unknown as ConsumeMessage;

describe("toPublishArgs", () => {
  it("publica na exchange de pedidos com a routing key do evento", () => {
    const args = toPublishArgs({
      messageId: "event-1",
      routingKey: "order.paid",
      aggregateId: "order-1",
      occurredAt: OCCURRED_AT,
      payload: { paidAt: "2026-12-08T15:00:00.000Z" },
      headers: { traceparent: "00-abc-def-01" },
    });

    expect(args.exchange).toBe("orders");
    expect(args.routingKey).toBe("order.paid");
    expect(JSON.parse(args.content.toString())).toEqual({
      paidAt: "2026-12-08T15:00:00.000Z",
    });
    expect(args.options).toEqual({
      messageId: "event-1",
      type: "order.paid",
      timestamp: Math.floor(OCCURRED_AT.getTime() / 1000),
      contentType: "application/json",
      persistent: true,
      appId: "api",
      headers: { traceparent: "00-abc-def-01", "aggregate-id": "order-1" },
    });
  });
});

describe("toIncomingMessage", () => {
  it("traduz a mensagem do amqplib", () => {
    const message = expectRight(
      toIncomingMessage(
        consumeMessage({
          headers: { "aggregate-id": "order-1", traceparent: "00-a-b-01" },
        }),
      ),
    );

    expect(message).toEqual({
      messageId: "event-1",
      routingKey: "order.paid",
      aggregateId: "order-1",
      body: { paidAt: "x" },
      headers: { "aggregate-id": "order-1", traceparent: "00-a-b-01" },
    });
  });

  it.each([
    ["sem messageId", consumeMessage({ messageId: undefined })],
    ["messageId vazio", consumeMessage({ messageId: "" })],
    ["sem aggregate-id", consumeMessage({ headers: {} })],
    ["corpo que não é JSON", consumeMessage({ content: "não é json" })],
  ])("rejeita mensagem %s", (_, msg) => {
    expect(expectLeft(toIncomingMessage(msg))).toBeInstanceOf(
      InvalidMessageError,
    );
  });
});

describe("retryCountOf", () => {
  it.each([
    [{ "aggregate-id": "o" }, 0],
    [{ "x-retry-count": 2 }, 2],
    [{ "x-retry-count": "2" }, 0], // só número conta
    [{ "x-retry-count": -1 }, 0],
  ])("headers %j → %i", (headers, expected) => {
    expect(retryCountOf(consumeMessage({ headers }))).toBe(expected);
  });
});

describe("toRetryPublishOptions", () => {
  it("copia a mensagem, incrementa o contador e define o atraso", () => {
    const options = toRetryPublishOptions(
      consumeMessage({
        headers: { "aggregate-id": "order-1", "x-retry-count": 1 },
      }),
      5000,
    );

    expect(options).toMatchObject({
      messageId: "event-1",
      type: "order.paid",
      persistent: true,
      expiration: "5000",
      headers: { "aggregate-id": "order-1", "x-retry-count": 2 },
    });
  });

  it("guarda a routing key de publicação no x-original-routing-key", () => {
    const options = toRetryPublishOptions(consumeMessage(), 5000);

    expect(options.headers).toMatchObject({ "x-original-routing-key": "order.paid" });
  });

  it("numa segunda volta, mantém a key original (não o nome da fila)", () => {
    const options = toRetryPublishOptions(
      consumeMessage({
        routingKey: "api.payment",
        headers: { "aggregate-id": "order-1", "x-retry-count": 1, "x-original-routing-key": "order.paid" },
      }),
      5000,
    );

    expect(options.headers).toMatchObject({ "x-original-routing-key": "order.paid" });
  });
});

describe("originalRoutingKeyOf", () => {
  it.each([
    ["sem header: a do envelope", {}, "order.paid"],
    ["com header: a do header", { "x-original-routing-key": "order.created" }, "order.created"],
    ["header vazio: a do envelope", { "x-original-routing-key": "" }, "order.paid"],
  ])("%s", (_case, extra, expected) => {
    const msg = consumeMessage({ headers: { "aggregate-id": "order-1", ...extra } });

    expect(originalRoutingKeyOf(msg)).toBe(expected);
  });

  it("toIncomingMessage usa a key original depois do retry", () => {
    const msg = consumeMessage({
      routingKey: "api.payment",
      headers: { "aggregate-id": "order-1", "x-original-routing-key": "order.paid" },
    });

    expect(expectRight(toIncomingMessage(msg)).routingKey).toBe("order.paid");
  });
});

describe("decideOnFailure", () => {
  it("mensagem inválida vai direto para a DLQ", () => {
    expect(decideOnFailure(new InvalidMessageError("x"), 0, 5)).toEqual({
      action: "dead-letter",
      reason: "invalid_message",
    });
  });

  it("erro transitório tenta de novo", () => {
    expect(decideOnFailure(new Error("redis fora"), 0, 5)).toEqual({
      action: "retry",
      attempt: 1,
    });
  });

  it("na última tentativa permitida ainda tenta", () => {
    expect(decideOnFailure(new Error("x"), 4, 5)).toEqual({
      action: "retry",
      attempt: 5,
    });
  });

  it("esgotou as tentativas: DLQ", () => {
    expect(decideOnFailure(new Error("x"), 5, 5)).toEqual({
      action: "dead-letter",
      reason: "max_retries_exceeded",
    });
  });
});
