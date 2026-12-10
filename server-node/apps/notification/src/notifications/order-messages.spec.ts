import { describe, expect, it } from "vitest";
import { InvalidMessageError } from "@/messaging/incoming-message";
import { ORDER_ROUTING_KEYS, type OrderRoutingKey } from "@/messaging/topology";
import { ana, ORDER_ID } from "@/test-support/fakes";
import { buildOrderMessage, formatCents, shortOrderId } from "./order-messages";

const payloads: Record<OrderRoutingKey, unknown> = {
  "order.created": {
    userId: ana.userId,
    cardLast4: "0001",
    totalCents: 34800,
    items: [
      { productId: "p1", quantity: 2, unitPriceCents: 14900 },
      { productId: "p2", quantity: 1, unitPriceCents: 5000 },
    ],
  },
  "order.paid": { userId: ana.userId, paidAt: "2026-01-01T10:00:00Z", paymentReference: "pay_1", items: [] },
  "order.payment_failed": { failedAt: "2026-01-01T10:00:00Z", reason: "Saldo insuficiente" },
  "order.shipped": { userId: ana.userId, shippedAt: "2026-01-01T10:00:00Z" },
  "order.delivered": { deliveredAt: "2026-01-01T10:00:00Z" },
  "order.delivery_failed": { deliveryFailedAt: "2026-01-01T10:00:00Z", reason: "Endereço não encontrado" },
  "order.refunded": { refundedAt: "2026-01-01T10:00:00Z", refundReference: "ref_1" },
};

describe("buildOrderMessage", () => {
  it.each(ORDER_ROUTING_KEYS)("%s: título e corpo com o pedido e o nome do cliente", (routingKey) => {
    const message = buildOrderMessage(routingKey, payloads[routingKey], ana, ORDER_ID);

    expect(message.title).toContain(`#${shortOrderId(ORDER_ID)}`);
    expect(message.body).toContain("Olá, Ana!");
    expect(message.tags.length).toBeGreaterThan(0);
  });

  it("order.created: quantidade de itens e total em reais", () => {
    const { body } = buildOrderMessage("order.created", payloads["order.created"], ana, ORDER_ID);
    expect(body).toContain("3 itens");
    expect(body).toContain(formatCents(34800));
  });

  it.each(["order.payment_failed", "order.delivery_failed"] as const)("%s: mostra o motivo, com prioridade alta", (key) => {
    const message = buildOrderMessage(key, payloads[key], ana, ORDER_ID);
    expect(message.body).toContain((payloads[key] as { reason: string }).reason);
    expect(message.priority).toBe(4);
  });

  it.each([
    ["order.created", { totalCents: "10" }],
    ["order.payment_failed", {}],
    ["order.paid", "não é objeto"],
  ] as const)("%s com payload inválido → InvalidMessageError", (key, body) => {
    expect(() => buildOrderMessage(key, body, ana, ORDER_ID)).toThrow(InvalidMessageError);
  });
});

describe("formatCents", () => {
  it("centavos → reais", () => {
    expect(formatCents(14900)).toBe("R$ 149,00");
  });
});
