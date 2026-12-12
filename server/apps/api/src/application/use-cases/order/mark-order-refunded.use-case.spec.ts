import { beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError } from "@/domain/errors/order.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { makeOrder } from "@test/factories/make-order";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { MarkOrderRefunded } from "./mark-order-refunded.use-case";

const NOW = new Date("2026-12-10T15:00:00Z");
const AT = new Date("2026-12-10T14:58:00Z"); // hora do fato (≠ do relógio da api)
const input = { eventId: "event-1", consumer: "api.test", orderId: "order-1", occurredAt: AT, ...{ refundReference: "refund-9" } };

describe("MarkOrderRefunded", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;

  const run = (override: Partial<typeof input> = {}) =>
    new MarkOrderRefunded({
      unitOfWork: new InMemoryUnitOfWork({ orders, outbox, inbox: new InMemoryInboxRepository() }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    }).execute({ ...input, ...override });

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.DeliveryFailed })]);
    outbox = new InMemoryOutboxRepository();
  });

  it("DeliveryFailed → Refunded: grava o status e os dados e publica order.refunded", async () => {
    expect(expectRight(await run())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({ status: OrderStatusEnum.Refunded, ...{ refundReference: "refund-9", refundedAt: AT } });
    expect(outbox.items).toMatchObject([{ type: "order.refunded", aggregateId: "order-1", payload: { refundReference: "refund-9" } }]);
  });

  it("a partir de Shipped → InvalidOrderTransitionError, nada muda", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Shipped })]);

    expect(expectLeft(await run())).toBeInstanceOf(InvalidOrderTransitionError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Shipped);
    expect(outbox.items).toEqual([]);
  });

  it("refundReference vazio → InvalidValueError, nada muda", async () => {
    expect(expectLeft(await run({ refundReference: "  " }))).toBeInstanceOf(InvalidValueError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.DeliveryFailed);
    expect(outbox.items).toEqual([]);
  });
});
