import { describe, expect, it } from "vitest";
import { InvalidMessageError } from "@/messaging/incoming-message";
import { FakeDeliveryPublisher, fixedClock, incoming, silentLogger } from "@/test-support/fakes";
import { factId } from "./fact-ids";
import { DELIVERY_SCHEDULED, OrderShippedHandler } from "./order-shipped.handler";

const ORDER = "0193a000-0000-7000-8000-0000000000aa";
const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

function makeHandler(publisher = new FakeDeliveryPublisher(), random = () => 0.5) {
  const handler = new OrderShippedHandler({
    publisher,
    clock: fixedClock(),
    logger: silentLogger,
    waitBucketsSeconds: [180, 210, 240, 270, 300],
    random,
  });
  return { handler, publisher };
}

describe("OrderShippedHandler", () => {
  it("só agenda a entrega no balde sorteado, sem publicar fato (o envio é da api)", async () => {
    const { handler, publisher } = makeHandler();

    await handler.handle(incoming({ headers: { traceparent: TRACEPARENT } }));

    expect(publisher.calls).toEqual([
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

  it("reentrega do mesmo order.shipped agenda com o mesmo id (a inbox da api descarta o delivered repetido)", async () => {
    const { handler, publisher } = makeHandler();

    await handler.handle(incoming());
    await handler.handle(incoming({ messageId: "outro-envio" }));

    const [first, second] = publisher.calls.map((call) => call.message.messageId);
    expect(first).toBe(second);
  });

  it("falha ao agendar: propaga o erro (vai para o retry)", async () => {
    const { handler, publisher } = makeHandler(new FakeDeliveryPublisher("schedule"));

    await expect(handler.handle(incoming())).rejects.toThrow("broker fora");
    expect(publisher.calls).toEqual([]);
  });

  it.each(["order.paid", "order.created"])("routing key %s → InvalidMessageError (DLQ)", async (routingKey) => {
    const { handler, publisher } = makeHandler();

    await expect(handler.handle(incoming({ routingKey }))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(publisher.calls).toEqual([]);
  });
});
