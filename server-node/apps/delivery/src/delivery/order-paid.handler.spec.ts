import { describe, expect, it } from "vitest";
import { InvalidMessageError } from "@/messaging/incoming-message";
import { FakeDeliveryPublisher, fixedClock, incoming, silentLogger } from "@/test-support/fakes";
import { factId } from "./fact-ids";
import { DELIVERY_SCHEDULED, OrderPaidHandler } from "./order-paid.handler";

const ORDER = "0193a000-0000-7000-8000-0000000000aa";
const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

function makeHandler(publisher = new FakeDeliveryPublisher(), random = () => 0.5) {
  const handler = new OrderPaidHandler({
    publisher,
    clock: fixedClock(),
    logger: silentLogger,
    waitBucketsSeconds: [180, 210, 240, 270, 300],
    random,
  });
  return { handler, publisher };
}

describe("OrderPaidHandler", () => {
  it("publica delivery.shipped e depois agenda a entrega no balde sorteado", async () => {
    const { handler, publisher } = makeHandler();

    await handler.handle(incoming({ headers: { traceparent: TRACEPARENT } }));

    expect(publisher.calls).toEqual([
      {
        kind: "fact",
        routingKey: "delivery.shipped",
        message: {
          messageId: factId(ORDER, "shipped"),
          type: "delivery.shipped",
          aggregateId: ORDER,
          occurredAt: new Date("2026-01-01T10:00:00.000Z"),
          payload: { shippedAt: "2026-01-01T10:00:00.000Z" },
          traceparent: TRACEPARENT,
        },
      },
      {
        kind: "schedule",
        delaySeconds: 240,
        message: {
          messageId: factId(ORDER, "delivered"),
          type: DELIVERY_SCHEDULED,
          aggregateId: ORDER,
          occurredAt: new Date("2026-01-01T10:00:00.000Z"),
          payload: { orderId: ORDER },
          traceparent: TRACEPARENT,
        },
      },
    ]);
  });

  it("sem traceparent na mensagem: segue sem", async () => {
    const { handler, publisher } = makeHandler();

    await handler.handle(incoming());

    expect(publisher.calls.every((call) => call.message.traceparent === undefined)).toBe(true);
  });

  it("reentrega do mesmo order.paid gera os mesmos ids (a inbox da api descarta)", async () => {
    const { handler, publisher } = makeHandler();

    await handler.handle(incoming());
    await handler.handle(incoming({ messageId: "outro-envio" }));

    const ids = publisher.calls.map((call) => call.message.messageId);
    expect(ids.slice(0, 2)).toEqual(ids.slice(2));
  });

  it("falha ao publicar o shipped: não agenda e propaga o erro (vai para o retry)", async () => {
    const { handler, publisher } = makeHandler(new FakeDeliveryPublisher("fact"));

    await expect(handler.handle(incoming())).rejects.toThrow("broker fora");
    expect(publisher.calls).toEqual([]);
  });

  it("routing key que não é order.paid → InvalidMessageError (DLQ)", async () => {
    const { handler, publisher } = makeHandler();

    await expect(handler.handle(incoming({ routingKey: "order.created" }))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(publisher.calls).toEqual([]);
  });
});
