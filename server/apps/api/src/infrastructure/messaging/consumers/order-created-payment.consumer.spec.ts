import { beforeEach, describe, expect, it } from "vitest";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import { MarkOrderPaymentFailed } from "@/application/use-cases/order/mark-order-payment-failed.use-case";
import { ProcessOrderPayment } from "@/application/use-cases/payment/process-order-payment.use-case";
import { left } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { OrderVersionConflictError } from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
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
      unitOfWork: new InMemoryUnitOfWork({ orders: orderRepository }),
      clock: new FixedClock(),
      logger: new SpyLogger(),
    };
    return new OrderCreatedPaymentConsumer(
      new ProcessOrderPayment(
        gateway,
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

  it("pede a cobrança com o cartão e o total do payload e dá ack; o pedido continua PENDING", async () => {
    await expect(sut.handle(message(validBody))).resolves.toBeUndefined();

    expect(gateway.charges).toMatchObject([
      { idempotencyKey: "payment:order-1", orderId: "order-1", cardLast4: "0004", amountCents: 9980 },
    ]);
    expect(await status()).toBe(OrderStatusEnum.Pending); // PAID vem pelo webhook
  });

  it("mensagem repetida termina sem erro (ack), com a mesma idempotency key", async () => {
    await sut.handle(message(validBody));

    await expect(sut.handle(message(validBody))).resolves.toBeUndefined();
    expect(gateway.charges.map((c) => c.idempotencyKey)).toEqual(["payment:order-1", "payment:order-1"]);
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

  // Os casos abaixo só acontecem na desistência (última tentativa com o payment fora do ar), o
  // único caminho que aplica transição neste consumer.
  const giveUp = (aggregateId = "order-1") => {
    gateway.onCharge = unavailable;
    return sut.handle(message(validBody, { aggregateId, retryCount: MAX_RETRIES }));
  };

  it("desistência com pedido inexistente → DLQ", async () => {
    await expect(giveUp("missing")).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it("desistência com pedido que já não está PENDING (ex.: o webhook já aplicou PAID) → DLQ", async () => {
    orders = new InMemoryOrderRepository([makeOrder({ status: OrderStatusEnum.Paid })]);
    sut = build(orders);

    await expect(giveUp()).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it("desistência com conflito de version → erro comum (retry)", async () => {
    class Conflicting extends InMemoryOrderRepository {
      override update(order: Parameters<InMemoryOrderRepository["update"]>[0]) {
        return Promise.resolve(left(new OrderVersionConflictError(order.id, order.version)));
      }
    }
    sut = build(new Conflicting([makeOrder()]));

    const error: unknown = await giveUp().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(InvalidMessageError);
  });
});
