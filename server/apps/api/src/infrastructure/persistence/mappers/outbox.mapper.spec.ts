import { describe, expect, it } from "vitest";
import type { DomainEvent } from "@/core/domain-event";
import { OutboxMapper } from "./outbox.mapper";

const event: DomainEvent = {
  eventId: "event-1",
  name: "order.paid",
  aggregateId: "order-1",
  occurredAt: new Date("2026-01-01T10:00:00.123Z"),
  payload: { orderId: "order-1", totalCents: 9980 },
};

const row = {
  id: "event-1",
  aggregateType: "order",
  aggregateId: "order-1",
  type: "order.paid",
  payload: { orderId: "order-1", totalCents: 9980 },
  headers: { traceparent: "00-abc-def-01" } as unknown,
  createdAt: "2026-01-01T10:00:00.123Z",
  publishedAt: null as string | null,
};

describe("OutboxMapper", () => {
  describe("fromEvent", () => {
    it("usa eventId como id, o nome como type e occurredAt como createdAt", () => {
      const headers = { traceparent: "00-abc-def-01" };

      expect(OutboxMapper.fromEvent("order", event, headers)).toEqual({
        id: "event-1",
        aggregateType: "order",
        aggregateId: "order-1",
        type: "order.paid",
        payload: { orderId: "order-1", totalCents: 9980 },
        headers: { traceparent: "00-abc-def-01" },
        createdAt: "2026-01-01T10:00:00.123Z",
        publishedAt: null,
      });
    });

    it("aceita headers vazios", () => {
      expect(OutboxMapper.fromEvent("order", event, {}).headers).toEqual({});
    });
  });

  describe("toMessage", () => {
    it("converte a linha pendente na mensagem", () => {
      expect(OutboxMapper.toMessage(row)).toEqual({
        id: "event-1",
        aggregateType: "order",
        aggregateId: "order-1",
        type: "order.paid",
        payload: { orderId: "order-1", totalCents: 9980 },
        headers: { traceparent: "00-abc-def-01" },
        createdAt: new Date("2026-01-01T10:00:00.123Z"),
        publishedAt: null,
      });
    });

    it("converte publishedAt preenchido em Date", () => {
      const message = OutboxMapper.toMessage({
        ...row,
        publishedAt: "2026-01-01 07:00:05-03",
      });

      expect(message.publishedAt).toEqual(new Date("2026-01-01T10:00:05Z"));
    });

    it("descarta headers que não são string", () => {
      const message = OutboxMapper.toMessage({
        ...row,
        headers: {
          traceparent: "00-abc-def-01",
          retries: 3,
          nested: { a: "b" },
          empty: null,
        },
      });

      expect(message.headers).toEqual({ traceparent: "00-abc-def-01" });
    });

    it.each([
      ["null", null],
      ["array", ["traceparent"]],
      ["string", "traceparent"],
      ["número", 42],
    ])("headers %s vira objeto vazio", (_label, headers) => {
      expect(OutboxMapper.toMessage({ ...row, headers }).headers).toEqual({});
    });
  });
});
