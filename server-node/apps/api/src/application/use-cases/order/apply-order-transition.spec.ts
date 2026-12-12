import { beforeEach, describe, expect, it } from "vitest";
import { left, type Either } from "@/core/either";
import type { Order } from "@/domain/entities/order.entity";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import {
  InvalidOrderTransitionError,
  OrderNotFoundError,
  OrderVersionConflictError,
} from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { SpyOrderMetrics } from "@test/fakes/spy-order-metrics";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { applyOrderTransition } from "./apply-order-transition";

const NOW = new Date("2026-12-10T15:00:00Z");
const AT = new Date("2026-12-10T14:58:00Z"); // hora do fato (≠ do relógio da api)
const CONSUMER = "api.delivery-status";
const trigger = { eventId: "event-1", consumer: CONSUMER, orderId: "order-1", occurredAt: AT };

/** Outro processo alterou o pedido entre a leitura e o update. */
class ConflictingOrderRepository extends InMemoryOrderRepository {
  override update(order: Order): Promise<Either<OrderVersionConflictError, void>> {
    return Promise.resolve(left(new OrderVersionConflictError(order.id, order.version)));
  }
}

describe("applyOrderTransition", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;
  let logger: SpyLogger;
  let metrics: SpyOrderMetrics;
  let uow: InMemoryUnitOfWork;

  /** A transição PAID → SHIPPED como exemplo; o caminho é o mesmo para todas. */
  const ship = (input = trigger) => {
    uow = new InMemoryUnitOfWork({ orders, outbox, inbox });
    return applyOrderTransition(
      { unitOfWork: uow, clock: new FixedClock(NOW), logger, metrics },
      input,
      OrderStatusEnum.Shipped,
      (order, now) => Promise.resolve(order.ship(now)),
    );
  };

  const saved = async () => {
    const order = await orders.findById("order-1");
    if (!order) throw new Error("pedido sumiu");
    return order;
  };

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Paid })]);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
    logger = new SpyLogger();
    metrics = new SpyOrderMetrics();
  });

  it("aplica: grava o status (version + 1), o evento no outbox e a mensagem na inbox", async () => {
    expect(expectRight(await ship())).toBe("applied");

    const order = await saved();
    // A data da transição e do evento é a do fato; a da inbox, o relógio da api.
    expect(order).toMatchObject({ status: OrderStatusEnum.Shipped, shippedAt: AT, version: 1 });
    expect(outbox.items).toMatchObject([
      { aggregateType: "order", aggregateId: "order-1", type: "order.shipped", createdAt: AT },
    ]);
    expect(inbox.items).toEqual([{ messageId: "event-1", consumer: CONSUMER, processedAt: NOW }]);
    // O histórico vai junto, no update do pedido, com a hora do fato.
    expect(orders.history).toEqual([
      { orderId: "order-1", status: OrderStatusEnum.Shipped, reason: null, occurredAt: AT },
    ]);
    expect(uow.commits).toBe(1);
    expect(logger.entries).toContainEqual({
      level: "info",
      message: "order.status_changed",
      ctx: { orderId: "order-1", eventId: "event-1", status: OrderStatusEnum.Shipped },
    });
  });

  it("mesma mensagem de novo → duplicate, sem tocar no pedido nem no outbox", async () => {
    await ship();

    expect(expectRight(await ship())).toBe("duplicate");
    expect((await saved()).version).toBe(1);
    expect(outbox.items).toHaveLength(1);
  });

  it("outra mensagem com o mesmo fato (pedido já no destino) → already_applied, sem novo evento", async () => {
    await ship();

    expect(expectRight(await ship({ ...trigger, eventId: "event-2" }))).toBe("already_applied");
    expect((await saved()).version).toBe(1);
    expect(outbox.items).toHaveLength(1);
    expect(orders.history).toHaveLength(1);
    // A mensagem fica registrada: reentregá-la é duplicate.
    expect(inbox.items.map((m) => m.messageId)).toEqual(["event-1", "event-2"]);
  });

  it("transição fora de ordem → InvalidOrderTransitionError, com rollback (inbox inclusive)", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Pending })]);

    const error = expectLeft(await ship());

    expect(error).toBeInstanceOf(InvalidOrderTransitionError);
    expect(await saved()).toMatchObject({ status: OrderStatusEnum.Pending, version: 0 });
    expect(outbox.items).toEqual([]);
    expect(inbox.items).toEqual([]);
    expect(orders.history).toEqual([]);
    expect(uow.rollbacks).toBe(1);
    expect(logger.entries.at(-1)).toMatchObject({ level: "warn", message: "order.transition_rejected" });
  });

  it("pedido inexistente → OrderNotFoundError, sem registrar na inbox", async () => {
    expect(expectLeft(await ship({ ...trigger, orderId: "missing" }))).toBeInstanceOf(OrderNotFoundError);
    expect(inbox.items).toEqual([]);
  });

  it("conflito de version → devolve o erro com rollback: o retry do consumer processa de novo", async () => {
    orders = new ConflictingOrderRepository([makeOrder({ status: OrderStatusEnum.Paid })]);

    expect(expectLeft(await ship())).toBeInstanceOf(OrderVersionConflictError);
    expect(outbox.items).toEqual([]);
    expect(inbox.items).toEqual([]);
    expect(uow.rollbacks).toBe(1);
  });

  describe("métricas de negócio", () => {
    it("aplicada: registra o status, o checkout do pedido e a hora do fato", async () => {
      const placedAt = (await saved()).placedAt;

      await ship();

      expect(metrics.changes).toEqual([{ status: OrderStatusEnum.Shipped, placedAt, occurredAt: AT }]);
    });

    it("duplicate e already_applied não contam de novo", async () => {
      await ship();
      await ship();
      await ship({ ...trigger, eventId: "event-2" });

      expect(metrics.changes).toHaveLength(1);
    });

    it("left (rollback) não conta", async () => {
      orders = new ConflictingOrderRepository([makeOrder({ status: OrderStatusEnum.Paid })]);

      await ship();

      expect(metrics.changes).toEqual([]);
    });
  });
});
