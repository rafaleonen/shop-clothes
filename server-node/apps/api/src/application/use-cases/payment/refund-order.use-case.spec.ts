import { beforeEach, describe, expect, it } from "vitest";
import { PaymentGatewayUnavailableError } from "@/application/errors/payment-gateway.errors";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError, OrderNotFoundError } from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { MarkOrderRefunded } from "../order/mark-order-refunded.use-case";
import { RefundOrder } from "./refund-order.use-case";

const NOW = new Date("2026-12-10T15:00:00Z");
const PROCESSED_AT = new Date("2026-12-10T14:59:58Z");
const input = { eventId: "event-1", consumer: "api.refund", orderId: "order-1" };

describe("RefundOrder", () => {
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let gateway: FakePaymentGateway;

  const run = (override: Partial<typeof input> = {}) =>
    new RefundOrder(
      orders,
      gateway,
      new MarkOrderRefunded({
        unitOfWork: new InMemoryUnitOfWork({ orders, outbox, inbox: new InMemoryInboxRepository() }),
        clock: new FixedClock(NOW),
        logger: new SpyLogger(),
      }),
    ).execute({ ...input, ...override });

  const seed = (status: OrderStatusEnum, paymentReference: string | null = "pay-7") => {
    orders = new InMemoryOrderRepository([makeOrder({ status, paymentReference })]);
  };

  beforeEach(() => {
    seed(OrderStatusEnum.DeliveryFailed);
    outbox = new InMemoryOutboxRepository();
    gateway = new FakePaymentGateway();
    gateway.onRefund = () => ({ reference: "refund-3", processedAt: PROCESSED_AT });
  });

  it("estorna o pagamento do pedido, pelo total, com a idempotency key do estorno", async () => {
    const order = await orders.findById("order-1");

    await run();

    expect(gateway.refunds).toEqual([
      { idempotencyKey: "refund:order-1", paymentReference: "pay-7", amountCents: order?.total.cents },
    ]);
  });

  it("DELIVERY_FAILED → REFUNDED com a referência e a data do estorno", async () => {
    expect(expectRight(await run())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.Refunded,
      refundReference: "refund-3",
      refundedAt: PROCESSED_AT,
    });
    expect(outbox.items).toMatchObject([{ type: "order.refunded" }]);
  });

  it("já REFUNDED → already_applied, sem chamar o gateway", async () => {
    seed(OrderStatusEnum.Refunded);

    expect(expectRight(await run())).toBe("already_applied");
    expect(gateway.refunds).toEqual([]);
  });

  it.each([OrderStatusEnum.Pending, OrderStatusEnum.Paid, OrderStatusEnum.Shipped, OrderStatusEnum.Delivered])(
    "%s → InvalidOrderTransitionError, sem estornar",
    async (status) => {
      seed(status);

      expect(expectLeft(await run())).toBeInstanceOf(InvalidOrderTransitionError);
      expect(gateway.refunds).toEqual([]);
    },
  );

  it("pedido inexistente → OrderNotFoundError, sem estornar", async () => {
    expect(expectLeft(await run({ orderId: "missing" }))).toBeInstanceOf(OrderNotFoundError);
    expect(gateway.refunds).toEqual([]);
  });

  it("gateway indisponível: a exceção sobe (retry) e o pedido continua DELIVERY_FAILED", async () => {
    gateway.onRefund = () => {
      throw new PaymentGatewayUnavailableError("timeout");
    };

    await expect(run()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.DeliveryFailed);
    expect(outbox.items).toEqual([]);
  });

  it("DELIVERY_FAILED sem referência de pagamento é bug: lança", async () => {
    seed(OrderStatusEnum.DeliveryFailed, null);

    await expect(run()).rejects.toThrow(/sem referência de pagamento/);
  });
});
