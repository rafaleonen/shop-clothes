import { describe, expect, it } from "vitest";
import { InvalidMessageError } from "@/messaging/incoming-message";
import { FakeDeliveryPublisher, fixedClock, incoming, silentLogger } from "@/test-support/fakes";
import { DeliverHandler } from "./deliver.handler";
import { factId } from "./fact-ids";

const ORDER = "0193a000-0000-7000-8000-0000000000aa";
const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

function makeHandler() {
  const publisher = new FakeDeliveryPublisher();
  const handler = new DeliverHandler(publisher, fixedClock("2026-01-01T10:04:00.000Z"), silentLogger);
  return { handler, publisher };
}

const scheduled = (override = {}) =>
  incoming({
    messageId: factId(ORDER, "delivered"),
    routingKey: "delivery.deliver",
    body: { orderId: ORDER },
    headers: { traceparent: TRACEPARENT },
    ...override,
  });

describe("DeliverHandler", () => {
  it("publica delivery.delivered com a hora da entrega e o id determinístico", async () => {
    const { handler, publisher } = makeHandler();

    await handler.handle(scheduled());

    expect(publisher.calls).toEqual([
      {
        kind: "fact",
        routingKey: "delivery.delivered",
        message: {
          messageId: factId(ORDER, "delivered"),
          type: "delivery.delivered",
          aggregateId: ORDER,
          occurredAt: new Date("2026-01-01T10:04:00.000Z"),
          payload: { deliveredAt: "2026-01-01T10:04:00.000Z" },
          traceparent: TRACEPARENT,
        },
      },
    ]);
  });

  it.each([
    ["corpo sem orderId", { body: {} }],
    ["corpo que não é objeto", { body: "x" }],
    ["orderId diferente do aggregate-id", { body: { orderId: "outro" } }],
  ])("%s → InvalidMessageError (DLQ)", async (_case, override) => {
    const { handler, publisher } = makeHandler();

    await expect(handler.handle(scheduled(override))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(publisher.calls).toEqual([]);
  });
});
