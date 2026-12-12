import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import type { App } from "@/main/types";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeTestApp } from "@test/helpers/make-test-app";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryInboxRepository } from "@test/repositories/in-memory-inbox.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";

const ORDER = "00000000-0000-4000-8000-000000000021";
const SHIRT = "00000000-0000-4000-8000-000000000011";
const MISSING = "00000000-0000-4000-8000-0000000000ff";
const PROCESSED_AT = "2026-01-01T09:59:58.000Z";

const payment = (status: "APPROVED" | "DECLINED", extra: object = {}) => ({
  id: "pay_1",
  orderId: ORDER,
  status,
  amountCents: 9980,
  createdAt: "2026-01-01T09:59:56.000Z",
  processedAt: PROCESSED_AT,
  ...extra,
});

const approved = (orderId = ORDER) => ({
  id: "evt_1",
  type: "payment.approved",
  occurredAt: PROCESSED_AT,
  data: { ...payment("APPROVED"), orderId },
});

describe("POST /webhooks/payments", () => {
  let app: App;
  let orders: InMemoryOrderRepository;
  let outbox: InMemoryOutboxRepository;
  let inbox: InMemoryInboxRepository;

  const start = async (status: OrderStatusEnum = OrderStatusEnum.Pending) => {
    orders = new InMemoryOrderRepository([
      makeOrder(
        { status, lines: makeOrderLines([makeOrderItem({ productId: SHIRT }, "00000000-0000-4000-8000-000000000031")]) },
        ORDER,
      ),
    ]);
    outbox = new InMemoryOutboxRepository();
    inbox = new InMemoryInboxRepository();
    app = await makeTestApp({
      repositories: {
        orders,
        outbox,
        inbox,
        stock: new InMemoryStockRepository([makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(2) }, SHIRT)]),
      },
    });
  };

  // `null`: sem o header (undefined cairia no valor padrão).
  const send = (body: unknown, webhookId: string | null = "evt_1") =>
    app.inject({
      method: "POST",
      url: "/webhooks/payments",
      headers: webhookId === null ? {} : { "webhook-id": webhookId },
      payload: body as object,
    });

  beforeEach(() => start());
  afterEach(() => app.close());

  it("payment.approved → 204 e o pedido vai a PAID com a referência e a data do gateway", async () => {
    const res = await send(approved());

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(await orders.findById(ORDER)).toMatchObject({
      status: OrderStatusEnum.Paid,
      paymentReference: "pay_1",
      paidAt: new Date(PROCESSED_AT),
    });
    expect(outbox.items).toMatchObject([{ type: "order.paid", aggregateId: ORDER }]);
    // O Webhook-Id ("evt_1") vira um UUID determinístico na inbox.
    expect(inbox.items).toEqual([expect.objectContaining({ consumer: "webhook.payment" })]);
    expect(inbox.items[0]?.messageId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("payment.declined → 204 e PAYMENT_FAILED com o motivo", async () => {
    const res = await send({
      id: "evt_2",
      type: "payment.declined",
      occurredAt: PROCESSED_AT,
      data: payment("DECLINED", { reason: "Recusado: sem saldo" }),
    });

    expect(res.statusCode).toBe(204);
    expect(await orders.findById(ORDER)).toMatchObject({
      status: OrderStatusEnum.PaymentFailed,
      failureReason: "Recusado: sem saldo",
      failedAt: new Date(PROCESSED_AT),
    });
  });

  it("refund.succeeded → 204 e DELIVERY_FAILED vira REFUNDED", async () => {
    await start(OrderStatusEnum.DeliveryFailed);

    const res = await send({
      id: "evt_3",
      type: "refund.succeeded",
      occurredAt: PROCESSED_AT,
      data: {
        id: "ref_1",
        paymentId: "pay_1",
        orderId: ORDER,
        status: "SUCCEEDED",
        amountCents: 9980,
        createdAt: "2026-01-01T09:59:56.000Z",
        processedAt: PROCESSED_AT,
      },
    });

    expect(res.statusCode).toBe(204);
    expect(await orders.findById(ORDER)).toMatchObject({ status: OrderStatusEnum.Refunded, refundReference: "ref_1" });
  });

  it("reenvio com o mesmo Webhook-Id → 204 de novo, sem um segundo evento", async () => {
    await send(approved());

    const res = await send(approved());

    expect(res.statusCode).toBe(204);
    expect(outbox.items).toHaveLength(1);
  });

  it("campos extras do provedor são aceitos (contrato pode crescer do lado de lá)", async () => {
    const res = await send({ ...approved(), livemode: false, data: { ...payment("APPROVED"), metadata: {} } });

    expect(res.statusCode).toBe(204);
  });

  it.each([
    ["sem Webhook-Id", approved(), null],
    ["tipo desconhecido", { ...approved(), type: "payment.refunded" }, "evt_1"],
    ["orderId que não é uuid", approved("pedido-1"), "evt_1"],
    ["declined sem motivo", { ...approved(), type: "payment.declined", data: payment("DECLINED") }, "evt_1"],
    ["occurredAt que não é data", { ...approved(), occurredAt: "ontem" }, "evt_1"],
  ])("400 VALIDATION_ERROR: %s", async (_case, body, webhookId) => {
    const res = await send(body, webhookId);

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    expect((await orders.findById(ORDER))?.status).toBe(OrderStatusEnum.Pending);
  });

  it("pedido inexistente → 404 (o gateway reenvia)", async () => {
    const res = await send(approved(MISSING));

    expect(res.statusCode).toBe(404);
  });

  it("transição inválida (aprovado para um pedido que já falhou) → 409, nada muda", async () => {
    await start(OrderStatusEnum.PaymentFailed);

    const res = await send(approved());

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: "invalid_order_transition" });
    expect(outbox.items).toEqual([]);
  });
});
