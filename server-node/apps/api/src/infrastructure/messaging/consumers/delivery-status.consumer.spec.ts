import { beforeEach, describe, expect, it } from "vitest";
import { DeliverOrder } from "@/application/use-cases/order/deliver-order.use-case";
import { MarkOrderDeliveryFailed } from "@/application/use-cases/order/mark-order-delivery-failed.use-case";
import { ShipOrder } from "@/application/use-cases/order/ship-order.use-case";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrder } from "@test/factories/make-order";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InvalidMessageError, type IncomingMessage } from "../incoming-message";
import { DeliveryStatusConsumer } from "./delivery-status.consumer";

const NOW = new Date("2026-12-10T15:00:00Z"); // relógio da api
const AT = "2026-12-10T14:30:00.000Z"; // hora do fato, no payload

const message = (
  routingKey: string,
  body: unknown,
  messageId = `event-${routingKey}`,
): IncomingMessage => ({
  messageId,
  routingKey,
  aggregateId: "order-1",
  body,
  headers: {},
});

describe("DeliveryStatusConsumer", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let sut: DeliveryStatusConsumer;

  const seed = (status: OrderStatusEnum) => {
    orders = new InMemoryOrderRepository([makeOrder({ status, paymentReference: "pay-1" })]);
    outbox = new InMemoryOutboxRepository();
    const deps = {
      unitOfWork: new InMemoryUnitOfWork({ orders, outbox }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    };
    sut = new DeliveryStatusConsumer(new ShipOrder(deps), new DeliverOrder(deps), new MarkOrderDeliveryFailed(deps));
  };

  const order = () => orders.findById("order-1");

  beforeEach(() => seed(OrderStatusEnum.Paid));

  it("delivery.shipped → SHIPPED com a data do payload e publica order.shipped", async () => {
    await sut.handle(message("delivery.shipped", { shippedAt: AT }));

    expect(await order()).toMatchObject({ status: OrderStatusEnum.Shipped, shippedAt: new Date(AT) });
    expect(outbox.items).toMatchObject([{ type: "order.shipped", createdAt: new Date(AT) }]);
  });

  it("delivery.delivered → DELIVERED com a data do payload", async () => {
    seed(OrderStatusEnum.Shipped);

    await sut.handle(message("delivery.delivered", { deliveredAt: AT }));

    expect(await order()).toMatchObject({ status: OrderStatusEnum.Delivered, deliveredAt: new Date(AT) });
  });

  it("delivery.failed → DELIVERY_FAILED com o motivo e a data do payload", async () => {
    seed(OrderStatusEnum.Shipped);

    await sut.handle(message("delivery.failed", { reason: "Endereço não encontrado", failedAt: AT }));

    expect(await order()).toMatchObject({
      status: OrderStatusEnum.DeliveryFailed,
      failureReason: "Endereço não encontrado",
      deliveryFailedAt: new Date(AT),
    });
    expect(outbox.items).toMatchObject([{ type: "order.delivery_failed" }]);
  });

  it("mensagem repetida termina sem erro (ack)", async () => {
    await sut.handle(message("delivery.shipped", { shippedAt: AT }));

    await expect(sut.handle(message("delivery.shipped", { shippedAt: AT }))).resolves.toBeUndefined();
    expect(outbox.items).toHaveLength(1);
  });

  it("o mesmo fato em outra mensagem (já SHIPPED) termina sem erro", async () => {
    await sut.handle(message("delivery.shipped", { shippedAt: AT }, "event-a"));

    await expect(sut.handle(message("delivery.shipped", { shippedAt: AT }, "event-b"))).resolves.toBeUndefined();
  });

  it("fora de ordem (delivered antes do shipped): erro comum, para o retry trazer de novo", async () => {
    const error: unknown = await sut
      .handle(message("delivery.delivered", { deliveredAt: AT }))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(InvalidMessageError);
    expect((await order())?.status).toBe(OrderStatusEnum.Paid);
  });

  it.each([
    ["delivery.shipped", {}],
    ["delivery.shipped", { shippedAt: "ontem" }],
    ["delivery.delivered", { shippedAt: AT }],
    ["delivery.failed", { failedAt: AT }],
    ["delivery.failed", { reason: "", failedAt: AT }],
  ])("%s com payload inválido %j → DLQ", async (routingKey, body) => {
    seed(OrderStatusEnum.Shipped);

    await expect(sut.handle(message(routingKey, body))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(outbox.items).toEqual([]);
  });

  it("routing key desconhecida → DLQ", async () => {
    await expect(sut.handle(message("delivery.lost", {}))).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it("pedido inexistente → DLQ", async () => {
    const msg = { ...message("delivery.shipped", { shippedAt: AT }), aggregateId: "missing" };

    await expect(sut.handle(msg)).rejects.toBeInstanceOf(InvalidMessageError);
  });
});
