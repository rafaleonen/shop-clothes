import { beforeEach, describe, expect, it } from "vitest";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import { MarkOrderRefunded } from "@/application/use-cases/order/mark-order-refunded.use-case";
import { RefundOrder } from "@/application/use-cases/payment/refund-order.use-case";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrder } from "@test/factories/make-order";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InvalidMessageError, type IncomingMessage } from "../incoming-message";
import { OrderDeliveryFailedRefundConsumer } from "./order-delivery-failed-refund.consumer";

const message = (body: unknown, aggregateId = "order-1"): IncomingMessage => ({
  messageId: "event-1",
  routingKey: "order.delivery_failed",
  aggregateId,
  body,
  headers: {},
});

const validBody = { reason: "Endereço não encontrado", deliveryFailedAt: "2026-12-10T14:30:00.000Z" };

describe("OrderDeliveryFailedRefundConsumer", () => {
  let orders: InMemoryOrderRepository;
  let gateway: FakePaymentGateway;
  let sut: OrderDeliveryFailedRefundConsumer;

  const seed = (status: OrderStatusEnum) => {
    orders = new InMemoryOrderRepository([makeOrder({ status, paymentReference: "pay-1" })]);
    gateway = new FakePaymentGateway();
    sut = new OrderDeliveryFailedRefundConsumer(
      new RefundOrder(
        orders,
        gateway,
        new MarkOrderRefunded({
          unitOfWork: new InMemoryUnitOfWork({ orders }),
          clock: new FixedClock(),
          logger: new SpyLogger(),
        }),
      ),
    );
  };

  beforeEach(() => seed(OrderStatusEnum.DeliveryFailed));

  const status = async () => (await orders.findById("order-1"))?.status;

  it("estorna e marca o pedido do aggregate-id como REFUNDED", async () => {
    await sut.handle(message(validBody));

    expect(gateway.refunds).toMatchObject([{ paymentReference: "pay-1" }]);
    expect(await status()).toBe(OrderStatusEnum.Refunded);
  });

  it("mensagem repetida termina sem erro (ack), sem estornar de novo", async () => {
    await sut.handle(message(validBody));

    await expect(sut.handle(message(validBody))).resolves.toBeUndefined();
    expect(gateway.refunds).toHaveLength(1);
  });

  it("payment fora do ar: lança o erro transitório (retry)", async () => {
    gateway.onRefund = () => {
      throw new PaymentGatewayUnavailableError("timeout");
    };

    await expect(sut.handle(message(validBody))).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(await status()).toBe(OrderStatusEnum.DeliveryFailed);
  });

  it("payment recusou a requisição (4xx) → DLQ", async () => {
    gateway.onRefund = () => {
      throw new PaymentRequestRejectedError("404", 404);
    };

    await expect(sut.handle(message(validBody))).rejects.toBeInstanceOf(InvalidMessageError);
  });

  it.each([
    ["sem reason", { deliveryFailedAt: validBody.deliveryFailedAt }],
    ["deliveryFailedAt que não é data", { ...validBody, deliveryFailedAt: "ontem" }],
  ])("rejeita mensagem inválida (%s) sem estornar", async (_, body) => {
    await expect(sut.handle(message(body))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(gateway.refunds).toEqual([]);
  });

  it("pedido fora de DELIVERY_FAILED → DLQ, sem estornar", async () => {
    seed(OrderStatusEnum.Delivered);

    await expect(sut.handle(message(validBody))).rejects.toBeInstanceOf(InvalidMessageError);
    expect(gateway.refunds).toEqual([]);
  });

  it("pedido inexistente → DLQ", async () => {
    await expect(sut.handle(message(validBody, "missing"))).rejects.toBeInstanceOf(InvalidMessageError);
  });
});
