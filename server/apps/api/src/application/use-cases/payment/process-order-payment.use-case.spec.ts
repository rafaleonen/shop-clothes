import { beforeEach, describe, expect, it } from "vitest";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrder } from "@test/factories/make-order";
import { FakePaymentGateway } from "@test/fakes/fake-payment-gateway";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { SpyLogger } from "@test/fakes/spy-logger";
import { expectRight } from "@test/helpers/either";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { MarkOrderPaymentFailed } from "../order/mark-order-payment-failed.use-case";
import { GATEWAY_UNAVAILABLE_REASON, ProcessOrderPayment } from "./process-order-payment.use-case";

const NOW = new Date("2026-12-10T15:00:00Z"); // relógio da api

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
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;
  let gateway: FakePaymentGateway;

  const run = (override: Partial<typeof input> = {}) => {
    const deps = {
      unitOfWork: new InMemoryUnitOfWork({ orders, outbox, inbox }),
      clock: new FixedClock(NOW),
      logger: new SpyLogger(),
    };
    return new ProcessOrderPayment(
      gateway,
      new MarkOrderPaymentFailed(deps),
      deps.clock,
      deps.logger,
    ).execute({ ...input, ...override });
  };

  beforeEach(() => {
    orders = new InMemoryOrderRepository([makeOrder()]);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
    gateway = new FakePaymentGateway();
    gateway.onCharge = () => ({ reference: "pay-7" });
  });

  it("cobra com a idempotency key do pedido, o valor e o cartão do evento", async () => {
    await run();

    expect(gateway.charges).toEqual([
      { idempotencyKey: "payment:order-1", orderId: "order-1", amountCents: 9980, cardLast4: "0001" },
    ]);
  });

  it("aceito → requested, sem transição, sem inbox e sem outbox (o resultado vem pelo webhook)", async () => {
    expect(expectRight(await run())).toBe("requested");

    expect((await orders.findById("order-1"))?.status).toBe(OrderStatusEnum.Pending);
    expect(outbox.items).toEqual([]);
    expect(inbox.items).toEqual([]);
  });

  it("mensagem repetida: pede de novo com a mesma chave (o gateway não cobra duas vezes)", async () => {
    await run();
    await run();

    expect(gateway.charges.map((c) => c.idempotencyKey)).toEqual(["payment:order-1", "payment:order-1"]);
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
});
