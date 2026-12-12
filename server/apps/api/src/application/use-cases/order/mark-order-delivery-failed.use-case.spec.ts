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
import { MarkOrderDeliveryFailed } from "./mark-order-delivery-failed.use-case";

const NOW = new Date("2026-12-10T15:00:00Z");
const AT = new Date("2026-12-10T14:58:00Z"); // hora do fato (≠ do relógio da api)
const input = { eventId: "event-1", consumer: "api.test", orderId: "order-1", occurredAt: AT, ...{ reason: "Destinatário ausente" } };

describe("MarkOrderDeliveryFailed", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;

  const run = (override: Partial<typeof input> = {}) =>
    new MarkOrderDeliveryFailed({
      unitOfWork: new InMemoryUnitOfWork({ orders, outbox, inbox: new InMemoryInboxRepository() }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    }).execute({ ...input, ...override });

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Shipped })]);
    outbox = new InMemoryOutboxRepository();
  });

  it("Shipped → DeliveryFailed: grava o status e os dados e publica order.delivery_failed", async () => {
    expect(expectRight(await run())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({ status: OrderStatusEnum.DeliveryFailed, ...{ failureReason: "Destinatário ausente", deliveryFailedAt: AT } });
    expect(outbox.items).toMatchObject([{ type: "order.delivery_failed", aggregateId: "order-1", payload: { reason: "Destinatário ausente" } }]);
  });

  it("a partir de Delivered → InvalidOrderTransitionError, nada muda", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Delivered })]);

    expect(expectLeft(await run())).toBeInstanceOf(InvalidOrderTransitionError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Delivered);
    expect(outbox.items).toEqual([]);
  });

  it("reason vazio → InvalidValueError, nada muda", async () => {
    expect(expectLeft(await run({ reason: "  " }))).toBeInstanceOf(InvalidValueError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Shipped);
    expect(outbox.items).toEqual([]);
  });
});
