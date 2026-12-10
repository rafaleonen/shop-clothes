import { beforeEach, describe, expect, it } from "vitest";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import { MarkOrderPaid } from "@/application/use-cases/order/mark-order-paid.use-case";
import { MarkOrderPaymentFailed } from "@/application/use-cases/order/mark-order-payment-failed.use-case";
import { ProcessOrderPayment } from "@/application/use-cases/payment/process-order-payment.use-case";
import { left } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import { StockAllocationService } from "@/domain/services/stock-allocation.service";
import { makeOrder } from "@test/factories/make-order";
import { makeStockItem } from "@test/factories/make-stock-item";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InvalidMessageError, type IncomingMessage } from "../incoming-message";
import { OrderCreatedPaymentConsumer } from "./order-created-payment.consumer";

const MAX_RETRIES = 3;

const message = (
  body: unknown,
  { aggregateId = "order-1", retryCount }: { aggregateId?: string; retryCount?: number } = {},
): IncomingMessage => ({
  messageId: "event-1",
  routingKey: "order.created",
  aggregateId,
  body,
  headers: retryCount === undefined ? {} : { "x-retry-count": retryCount },
});

const validBody = {
  userId: "user-1",
  cardLast4: "0004",
  totalCents: 9980,
  items: [{ productId: "product-1", quantity: 2 }],
};

const unavailable = () => {
  throw new PaymentGatewayUnavailableError("payment respondeu 503");
};

describe("OrderCreatedPaymentConsumer", () => {
  let orders: InMemoryOrderRepository;
  let gateway: FakePaymentGateway;
  let sut: OrderCreatedPaymentConsumer;

  const build = (orderRepository: InMemoryOrderRepository) => {
    const deps = {
      unitOfWork: new InMemoryUnitOfWork({
        orders: orderRepository,
        stock: new InMemoryStockRepository([
          makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(2) }, "product-1"),
        ]),
      }),
      clock: new FixedClock(),
      logger: new SpyLogger(),
    };
    return new OrderCreatedPaymentConsumer(
      new ProcessOrderPayment(
        gateway,
        new MarkOrderPaid(deps, new StockAllocationService()),
        new MarkOrderPaymentFailed(deps),
        deps.clock,
        deps.logger,
      ),
      MAX_RETRIES,
    );
  };

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder()]);
    gateway = new FakePaymentGateway();
    sut = build(orders);
  });

  const status = async () => (await orders.findById("order-1"))?.status;

  it("cobra com o cartão e o total do payload e marca o pedido do aggregate-id como PAID", async () => {
    await sut.handle(message(validBody));

    expect(gateway.charges).toMatchObject([{ orderId: "order-1", cardLast4: "0004", amountCents: 9980 }]);
    expect(await status()).toBe(OrderStatusEnum.Paid);
  });

  it("mensagem repetida termina sem erro (ack)", async () => {
    await sut.handle(message(validBody));

    await expect(sut.handle(message(validBody))).resolves.toBeUndefined();
  });

  it("payment fora do ar antes da última tentativa: lança o erro transitório (retry)", async () => {
    gateway.onCharge = unavailable;

    await expect(sut.handle(message(validBody, { retryCount: MAX_RETRIES - 1 }))).rejects.toBeInstanceOf(
      PaymentGatewayUnavailableError,
    );
    expect(await status()).toBe(OrderStatusEnum.Pending);
  });

  it("payment fora do ar na última tentativa (x-retry-count = maxRetries): PAYMENT_FAILED e ack", async () => {
    gateway.onCharge = unavailable;

    await expect(sut.handle(message(validBody, { retryCount: MAX_RETRIES }))).resolves.toBeUndefined();
    expect(await status()).toBe(OrderStatusEnum.PaymentFailed);
  });

  it("payment recusou a requisição (4xx) → DLQ", async () => {
    gateway.onCharge = () => {
      throw new PaymentRequestRejectedError("409", 409);
    };

    await expect(sut.handle(message(validBody))).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it.each([
    ["sem cardLast4", { ...validBody, cardLast4: undefined }],
    ["cardLast4 com 3 dígitos", { ...validBody, cardLast4: "123" }],
    ["total zero", { ...validBody, totalCents: 0 }],
    ["sem itens", { ...validBody, items: [] }],
    ["corpo que não é objeto", "order.created"],
  ])("rejeita mensagem inválida (%s) sem chamar o payment", async (_, body) => {
    await expect(sut.handle(message(body))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(gateway.charges).toEqual([]);
  });

  it("pedido inexistente → DLQ", async () => {
    await expect(sut.handle(message(validBody, { aggregateId: "missing" }))).rejects.toBeInstanceOf(
      InvalidMessageError,
    );
  });

  it("pedido que já não está PENDING (transição inválida) → DLQ", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.PaymentFailed })]);
    sut = build(orders);

    await expect(sut.handle(message(validBody))).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it("conflito de version → erro comum (retry)", async () => {
    class Conflicting extends InMemoryOrderRepository {
      override update(order: Parameters<InMemoryOrderRepository["update"]>[0]) {
        return Promise.resolve(left(new OrderVersionConflictError(order.id, order.version)));
      }
    }
    sut = build(new Conflicting([makeOrder()]));

    const error: unknown = await sut.handle(message(validBody)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(InvalidMessageError);
  });
});
