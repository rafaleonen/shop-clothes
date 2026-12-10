import { beforeEach, describe, expect, it } from "vitest";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeOrder } from "@test/factories/make-order";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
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
import { GATEWAY_UNAVAILABLE_REASON, ProcessOrderPayment } from "./process-order-payment.use-case";

const NOW = new Date("2026-12-10T15:00:00Z"); // relógio da api
const PROCESSED_AT = new Date("2026-12-10T14:59:58Z"); // hora em que o gateway processou

const input = {
  eventId: "event-1",
  consumer: "api.payment",
  orderId: "order-1",
  amountCents: 9980,
  cardLast4: "0001",
  finalAttempt: false,
};

describe("ProcessOrderPayment", () => {
  let orders: InMemoryOrderRepository;
  let stock: InMemoryStockRepository;
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;
  let gateway: FakePaymentGateway;

  const run = (override: Partial<typeof input> = {}) => {
    const deps = {
      unitOfWork: new InMemoryUnitOfWork({ orders, stock, outbox, inbox }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    };
    return new ProcessOrderPayment(
      gateway,
      new MarkOrderPaid(deps, new StockAllocationService()),
      new MarkOrderPaymentFailed(deps),
      deps.clock,
      deps.logger,
    ).execute({ ...input, ...override });
  };

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder()]);
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(2) }, "product-1"),
    ]);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
    gateway = new FakePaymentGateway();
    gateway.onCharge = () => ({ status: "approved", reference: "pay-7", processedAt: PROCESSED_AT });
  });

  it("cobra com a idempotency key do pedido, o valor e o cartão do evento", async () => {
    await run();

    expect(gateway.charges).toEqual([
      { idempotencyKey: "payment:order-1", orderId: "order-1", amountCents: 9980, cardLast4: "0001" },
    ]);
  });

  it("aprovado → PAID com a referência e a data do gateway (não o relógio da api)", async () => {
    expect(expectRight(await run())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.Paid,
      paymentReference: "pay-7",
      paidAt: PROCESSED_AT,
    });
    expect(outbox.items).toMatchObject([{ type: "order.paid", createdAt: PROCESSED_AT }]);
    expect(inbox.items).toMatchObject([{ messageId: "event-1", consumer: "api.payment", processedAt: NOW }]);
  });

  it("recusado → PAYMENT_FAILED com o motivo e a data do gateway", async () => {
    gateway.onCharge = () => ({
      status: "declined",
      reference: "pay-8",
      reason: "Recusado: sem saldo",
      processedAt: PROCESSED_AT,
    });

    expect(expectRight(await run())).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.PaymentFailed,
      failureReason: "Recusado: sem saldo",
      failedAt: PROCESSED_AT,
    });
    expect(outbox.items).toMatchObject([{ type: "order.payment_failed" }]);
    expect(stock.movements).toEqual([]); // a liberação é outro consumer
  });

  it("mensagem repetida: o gateway devolve o mesmo resultado e a inbox descarta", async () => {
    await run();

    expect(expectRight(await run())).toBe("duplicate");
    expect(gateway.charges).toHaveLength(2);
    expect(outbox.items).toHaveLength(1);
  });

  it("gateway indisponível antes da última tentativa: a exceção sobe (retry) e nada muda", async () => {
    gateway.onCharge = () => {
      throw new PaymentGatewayUnavailableError("payment respondeu 503");
    };

    await expect(run()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Pending);
    expect(outbox.items).toEqual([]);
    expect(inbox.items).toEqual([]);
  });

  it("gateway indisponível na última tentativa: desiste e marca PAYMENT_FAILED com o relógio da api", async () => {
    gateway.onCharge = () => {
      throw new PaymentGatewayUnavailableError("payment respondeu 503");
    };

    expect(expectRight(await run({ finalAttempt: true }))).toBe("applied");

    expect(await orders.findById("order-1")).toMatchObject({
      status: OrderStatusEnum.PaymentFailed,
      failureReason: GATEWAY_UNAVAILABLE_REASON,
      failedAt: NOW,
    });
  });

  it("requisição recusada pelo gateway (4xx) sobe mesmo na última tentativa", async () => {
    gateway.onCharge = () => {
      throw new PaymentRequestRejectedError("409", 409);
    };

    await expect(run({ finalAttempt: true })).rejects.toBeInstanceOf(PaymentRequestRejectedError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Pending);
  });

  it("pedido inexistente → OrderNotFoundError", async () => {
    expect(expectLeft(await run({ orderId: "missing" }))).toBeInstanceOf(OrderNotFoundError);
  });
});
