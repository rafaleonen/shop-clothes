import { beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError } from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { DeliverOrder } from "./deliver-order.use-case";

const NOW = new Date("2026-12-10T15:00:00Z");
const AT = new Date("2026-12-10T14:58:00Z"); // hora do fato (≠ do relógio da api)
const input = { eventId: "event-1", consumer: "api.test", orderId: "order-1", occurredAt: AT, ...{} };

describe("DeliverOrder", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;

  const run = (override: Partial<typeof input> = {}) =>
    new DeliverOrder({
      unitOfWork: new InMemoryUnitOfWork({ orders, outbox, inbox: new InMemoryInboxRepository() }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    }).execute({ ...input, ...override });

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Shipped })]);
    outbox = new InMemoryOutboxRepository();
  });

  it("Shipped → Delivered: grava o status e os dados e publica order.delivered", async () => {
    expect(expectRight(await run())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({ status: OrderStatusEnum.Delivered, ...{ deliveredAt: AT } });
    expect(outbox.items).toMatchObject([{ type: "order.delivered", aggregateId: "order-1", payload: { deliveredAt: AT.toISOString() } }]);
  });

  it("a partir de Paid → InvalidOrderTransitionError, nada muda", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Paid })]);

    expect(expectLeft(await run())).toBeInstanceOf(InvalidOrderTransitionError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Paid);
    expect(outbox.items).toEqual([]);
  });
});
