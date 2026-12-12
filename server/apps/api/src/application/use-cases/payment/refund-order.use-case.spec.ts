import { beforeEach, describe, expect, it } from "vitest";
import { PaymentGatewayUnavailableError } from "@/application/errors/payment-gateway.errors";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError, OrderNotFoundError } from "@/domain/errors/order.errors";
import { makeOrder } from "@test/factories/make-order";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { RefundOrder } from "./refund-order.use-case";

const input = { eventId: "event-1", consumer: "api.refund", orderId: "order-1" };

describe("RefundOrder", () => {
  let orders: InMemoryOrderRepository;
  let gateway: FakePaymentGateway;

  const run = (override: Partial<typeof input> = {}) =>
    new RefundOrder(orders, gateway).execute({ ...input, ...override });

  const seed = (status: OrderStatusEnum, paymentReference: string | null = "pay-7") => {
    orders = new InMemoryOrderRepository([makeOrder({ status, paymentReference })]);
  };

  beforeEach(() => {
    seed(OrderStatusEnum.DeliveryFailed);
    gateway = new FakePaymentGateway();
  });

  it("estorna o pagamento do pedido, pelo total, com a idempotency key do estorno", async () => {
    const order = await orders.findById("order-1");

    await run();

    expect(gateway.refunds).toEqual([
      { idempotencyKey: "refund:order-1", paymentReference: "pay-7", amountCents: order?.total.cents },
    ]);
  });

  it("só pede: devolve requested e o pedido continua DELIVERY_FAILED (REFUNDED vem do webhook)", async () => {
    expect(expectRight(await run())).toBe("requested");

    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.DeliveryFailed);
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

  it("gateway indisponível: a exceção sobe (retry)", async () => {
    gateway.onRefund = () => {
      throw new PaymentGatewayUnavailableError("timeout");
    };

    await expect(run()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.DeliveryFailed);
  });

  it("DELIVERY_FAILED sem referência de pagamento é bug: lança", async () => {
    seed(OrderStatusEnum.DeliveryFailed, null);

    await expect(run()).rejects.toThrow(/sem referência de pagamento/);
  });
});
