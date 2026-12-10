import type { ConsumeMessage } from "amqplib";
import { describe, expect, it } from "vitest";
import { decideOnFailure, toIncomingMessage, toRetryPublishOptions } from "./amqp-message";
import { InvalidMessageError } from "./incoming-message";

function consumeMessage(
  properties: Partial<ConsumeMessage["properties"]> = {},
  content = '{"ok":true}',
): ConsumeMessage {
  return {
    content: Buffer.from(content),
    fields: { deliveryTag: 1, redelivered: false, exchange: "orders", routingKey: "order.paid", consumerTag: "c" },
    properties: {
      messageId: "evt-1",
      headers: { "aggregate-id": "order-1" },
      ...properties,
    } as ConsumeMessage["properties"],
  };
}

describe("toIncomingMessage", () => {
  it("traduz id, routing key, agregado, corpo e headers", () => {
    expect(toIncomingMessage(consumeMessage())).toEqual({
      messageId: "evt-1",
      routingKey: "order.paid",
      aggregateId: "order-1",
      body: { ok: true },
      headers: { "aggregate-id": "order-1" },
    });
  });

  it.each([
    ["sem messageId", consumeMessage({ messageId: undefined })],
    ["sem aggregate-id", consumeMessage({ headers: {} })],
    ["corpo que não é JSON", consumeMessage({}, "{oops")],
  ])("%s → InvalidMessageError", (_case, msg) => {
    expect(() => toIncomingMessage(msg)).toThrow(InvalidMessageError);
  });
});

describe("toRetryPublishOptions", () => {
  it("copia as propriedades, incrementa x-retry-count e põe o TTL", () => {
    const msg = consumeMessage({
      type: "order.paid",
      headers: { "aggregate-id": "order-1", "x-retry-count": 2 },
    });

    expect(toRetryPublishOptions(msg, 5000)).toMatchObject({
      messageId: "evt-1",
      type: "order.paid",
      persistent: true,
      expiration: "5000",
      headers: { "aggregate-id": "order-1", "x-retry-count": 3 },
    });
  });
});

describe("decideOnFailure", () => {
  it("inválida → DLQ, mesmo na primeira tentativa", () => {
    expect(decideOnFailure(new InvalidMessageError("x"), 0, 5)).toEqual({
      action: "dead-letter",
      reason: "invalid_message",
    });
  });

  it("transitório → retry até o limite; depois DLQ", () => {
    expect(decideOnFailure(new Error("x"), 4, 5)).toEqual({ action: "retry", attempt: 5 });
    expect(decideOnFailure(new Error("x"), 5, 5)).toEqual({ action: "dead-letter", reason: "max_retries_exceeded" });
  });
});
