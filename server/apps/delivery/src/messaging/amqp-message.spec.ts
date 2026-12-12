import type { ConsumeMessage } from "amqplib";
import { describe, expect, it } from "vitest";
import {
  decideOnFailure,
  toContent,
  toIncomingMessage,
  toPublishOptions,
  originalRoutingKeyOf,
  toRetryPublishOptions,
  type OutgoingMessage,
} from "./amqp-message";
import { InvalidMessageError } from "./incoming-message";

function consumeMessage(
  properties: Partial<ConsumeMessage["properties"]> = {},
  content = '{"ok":true}',
): ConsumeMessage {
  return {
    content: Buffer.from(content),
    fields: { deliveryTag: 1, redelivered: false, exchange: "orders", routingKey: "order.shipped", consumerTag: "c" },
    properties: {
      messageId: "evt-1",
      headers: { "aggregate-id": "order-1" },
      ...properties,
    } as ConsumeMessage["properties"],
  };
}

const outgoing: OutgoingMessage = {
  messageId: "id-1",
  type: "delivery.delivered",
  aggregateId: "order-1",
  occurredAt: new Date("2026-01-01T10:00:00.500Z"),
  payload: { deliveredAt: "2026-01-01T10:00:00.500Z" },
  traceparent: "00-abc-def-01",
};

describe("toPublishOptions / toContent", () => {
  it("monta as propriedades do contrato (contracts/events/README.md)", () => {
    expect(toPublishOptions(outgoing)).toEqual({
      messageId: "id-1",
      type: "delivery.delivered",
      timestamp: 1767261600, // segundos, truncado
      contentType: "application/json",
      persistent: true,
      appId: "delivery",
      headers: { "aggregate-id": "order-1", traceparent: "00-abc-def-01" },
    });
    expect(JSON.parse(toContent(outgoing).toString())).toEqual(outgoing.payload);
  });

  it("sem traceparent: o header não vai", () => {
    const { traceparent: _ignored, ...withoutTrace } = outgoing;
    expect(toPublishOptions(withoutTrace).headers).toEqual({ "aggregate-id": "order-1" });
  });
});

describe("toIncomingMessage", () => {
  it("traduz id, routing key, agregado, corpo e headers", () => {
    expect(toIncomingMessage(consumeMessage())).toEqual({
      messageId: "evt-1",
      routingKey: "order.shipped",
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
      type: "order.shipped",
      headers: { "aggregate-id": "order-1", "x-retry-count": 2 },
    });

    expect(toRetryPublishOptions(msg, 5000)).toMatchObject({
      messageId: "evt-1",
      type: "order.shipped",
      persistent: true,
      expiration: "5000",
      headers: { "aggregate-id": "order-1", "x-retry-count": 3, "x-original-routing-key": "order.shipped" },
    });
  });

  it("numa segunda volta, mantém a key original (não o nome da fila)", () => {
    const msg = afterRetry(consumeMessage({ headers: { "aggregate-id": "order-1", "x-original-routing-key": "order.shipped" } }));

    expect(toRetryPublishOptions(msg, 5000).headers).toMatchObject({ "x-original-routing-key": "order.shipped" });
  });
});

/** Como a mensagem chega depois da fila de retry: a routing key do envelope vira o nome da fila. */
function afterRetry(msg: ConsumeMessage): ConsumeMessage {
  return { ...msg, fields: { ...msg.fields, routingKey: "fila.qualquer" } };
}

describe("originalRoutingKeyOf", () => {
  it("sem header, usa a routing key do envelope", () => {
    expect(originalRoutingKeyOf(consumeMessage())).toBe("order.shipped");
  });

  it("depois do retry, usa o header e toIncomingMessage repassa a key original", () => {
    const msg = afterRetry(consumeMessage({ headers: { "aggregate-id": "order-1", "x-original-routing-key": "order.shipped" } }));

    expect(originalRoutingKeyOf(msg)).toBe("order.shipped");
    expect(toIncomingMessage(msg).routingKey).toBe("order.shipped");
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
