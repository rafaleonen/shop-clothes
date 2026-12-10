import { beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError, OrderNotFoundError } from "@/domain/errors/order.errors";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeOrder } from "@test/factories/make-order";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectLeft, expectRight } from "@test/helpers/either";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { MarkOrderPaid } from "../order/mark-order-paid.use-case";
import { MarkOrderPaymentFailed } from "../order/mark-order-payment-failed.use-case";
import { MarkOrderRefunded } from "../order/mark-order-refunded.use-case";
import { ApplyPaymentWebhook, PAYMENT_WEBHOOK_CONSUMER, type PaymentWebhookInput } from "./apply-payment-webhook.use-case";

const NOW = new Date("2026-12-10T15:00:00Z"); // relógio da api
const PROCESSED_AT = new Date("2026-12-10T14:59:58Z"); // hora em que o gateway processou

const approved: PaymentWebhookInput = {
  type: "payment.approved",
  eventId: "event-1",
  orderId: "order-1",
  occurredAt: PROCESSED_AT,
  paymentReference: "pay-7",
};

describe("ApplyPaymentWebhook", () => {
  let orders: InMemoryOrderRepository;
  let stock: InMemoryStockRepository;
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;

  const run = (input: PaymentWebhookInput) => {
    const deps = {
      unitOfWork: new InMemoryUnitOfWork({ orders, stock, outbox, inbox }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    };
    return new ApplyPaymentWebhook(
      new MarkOrderPaid(deps, new StockAllocationService()),
      new MarkOrderPaymentFailed(deps),
      new MarkOrderRefunded(deps),
    ).execute(input);
  };

  const seed = (status: OrderStatusEnum = OrderStatusEnum.Pending) => {
    orders = new InMemoryOrderRepository([makeOrder({ status })]);
  };

  beforeEach(() => {
    seed();
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(2) }, "product-1"),
    ]);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
  });

  it("payment.approved → PAID com a referência e a data do gateway; inbox pelo canal do webhook", async () => {
    expect(expectRight(await run(approved))).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.Paid,
      paymentReference: "pay-7",
      paidAt: PROCESSED_AT,
    });
    expect(outbox.items).toMatchObject([{ type: "order.paid", createdAt: PROCESSED_AT }]);
    expect(inbox.items).toMatchObject([{ messageId: "event-1", consumer: PAYMENT_WEBHOOK_CONSUMER, processedAt: NOW }]);
    expect(stock.movements).toMatchObject([{ type: "COMMIT" }]); // as reservas viraram saída
  });

  it("payment.declined → PAYMENT_FAILED com o motivo e a data do gateway", async () => {
    const result = await run({
      type: "payment.declined",
      eventId: "event-2",
      orderId: "order-1",
      occurredAt: PROCESSED_AT,
      reason: "Recusado: sem saldo",
    });

    expect(expectRight(result)).toBe("applied");
    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.PaymentFailed,
      failureReason: "Recusado: sem saldo",
      failedAt: PROCESSED_AT,
    });
    expect(outbox.items).toMatchObject([{ type: "order.payment_failed" }]);
  });

  it("refund.succeeded → REFUNDED com a referência e a data do estorno", async () => {
    seed(OrderStatusEnum.DeliveryFailed);

    const result = await run({
      type: "refund.succeeded",
      eventId: "event-3",
      orderId: "order-1",
      occurredAt: PROCESSED_AT,
      refundReference: "ref-3",
    });

    expect(expectRight(result)).toBe("applied");
    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.Refunded,
      refundReference: "ref-3",
      refundedAt: PROCESSED_AT,
    });
  });

  it("a mesma notificação de novo (reenvio do gateway) → duplicate, um evento só", async () => {
    await run(approved);

    expect(expectRight(await run(approved))).toBe("duplicate");
    expect(outbox.items).toHaveLength(1);
  });

  it("outra notificação do mesmo fato → already_applied", async () => {
    await run(approved);

    expect(expectRight(await run({ ...approved, eventId: "event-9" }))).toBe("already_applied");
    expect(outbox.items).toHaveLength(1);
  });

  it("pedido inexistente → OrderNotFoundError", async () => {
    expect(expectLeft(await run({ ...approved, orderId: "missing" }))).toBeInstanceOf(OrderNotFoundError);
  });

  it("aprovado para um pedido que já falhou (ex.: a api desistiu) → InvalidOrderTransitionError, nada muda", async () => {
    seed(OrderStatusEnum.PaymentFailed);

    expect(expectLeft(await run(approved))).toBeInstanceOf(InvalidOrderTransitionError);
    expect(outbox.items).toEqual([]);
    expect(inbox.items).toEqual([]);
  });
});
