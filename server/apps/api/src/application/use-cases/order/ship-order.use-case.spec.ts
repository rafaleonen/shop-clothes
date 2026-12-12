import { beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum, type OrderStatus } from "@/domain/enums/order.enums";
import {
  InvalidOrderTransitionError,
  OrderNotFoundError,
} from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { ShipOrder } from "./ship-order.use-case";

const NOW = new Date("2026-12-10T15:00:00Z");

describe("ShipOrder", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;

  const run = (orderId = "order-1") => {
    const unitOfWork = new InMemoryUnitOfWork({ orders, outbox, inbox });
    return new ShipOrder(
      { unitOfWork, clock: new FixedClock(NOW), logger: new SpyLogger() },
      orders,
    ).execute({ orderId });
  };

  const seed = (status: OrderStatus) => {
    orders = new InMemoryOrderRepository([makeOrder({ status })]);
  };

  beforeEach(() => {
    seed(OrderStatusEnum.Paid);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
  });

  it("Paid → Shipped com a hora da api; publica order.shipped e devolve o pedido gravado", async () => {
    const order = expectRight(await run());

    expect(order).toMatchObject({ id: "order-1", status: OrderStatusEnum.Shipped, shippedAt: NOW });
    expect(await orders.findById("order-1")).toMatchObject({ status: OrderStatusEnum.Shipped, shippedAt: NOW });
    expect(outbox.items).toMatchObject([
      { type: "order.shipped", aggregateId: "order-1", payload: { userId: "user-1", shippedAt: NOW.toISOString() } },
    ]);
  });

  it("comando, não mensagem: não registra nada na inbox", async () => {
    expectRight(await run());

    expect(inbox.items).toEqual([]);
  });

  it("já Shipped: devolve o pedido sem mudar nada nem publicar de novo", async () => {
    expectRight(await run());
    const version = (await orders.findById("order-1"))?.version;

    const again = expectRight(await run());

    expect(again).toMatchObject({ status: OrderStatusEnum.Shipped, version });
    expect(outbox.items).toHaveLength(1);
  });

  it.each([
    OrderStatusEnum.Pending,
    OrderStatusEnum.PaymentFailed,
    OrderStatusEnum.Delivered,
    OrderStatusEnum.DeliveryFailed,
    OrderStatusEnum.Refunded,
  ])("a partir de %s → InvalidOrderTransitionError, nada muda", async (status) => {
    seed(status);

    expect(expectLeft(await run())).toBeInstanceOf(InvalidOrderTransitionError);
    expect((await orders.findById("order-1"))?.status).toBe(status);
    expect(outbox.items).toEqual([]);
  });

  it("pedido inexistente → OrderNotFoundError", async () => {
    expect(expectLeft(await run("missing"))).toBeInstanceOf(OrderNotFoundError);
  });
});
