import { describe, expect, it } from "vitest";
import { makeGateway, PROCESSING_DELAY_MS } from "@/test-support/make-gateway";
import { DECLINE_REASON } from "./card-behavior";
import type { Payment, Refund } from "./types";

const ORDER_ID = "0193a000-0000-7000-8000-0000000000aa";
const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

const paymentInput = (cardLast4 = "0001") => ({ orderId: ORDER_ID, amountCents: 14900, cardLast4 });

describe("PaymentGateway.createPayment", () => {
  it("aceita como PENDING, sem processedAt, e agenda o processamento", () => {
    const { gateway, scheduler, webhooks } = makeGateway();

    const result = gateway.createPayment("payment:1", paymentInput());

    expect(result).toEqual({
      kind: "accepted",
      replayed: false,
      resource: {
        id: "pay_1",
        orderId: ORDER_ID,
        status: "PENDING",
        amountCents: 14900,
        createdAt: "2026-01-01T10:00:00.000Z",
      },
    });
    expect(scheduler.delays).toEqual([PROCESSING_DELAY_MS]);
    expect(webhooks.sent).toEqual([]);
  });

  it("depois do atraso: APPROVED com a hora do processamento e webhook payment.approved", async () => {
    const { gateway, scheduler, webhooks, clock } = makeGateway();
    gateway.createPayment("payment:1", paymentInput("0001"), TRACEPARENT);

    clock.advance(PROCESSING_DELAY_MS);
    await scheduler.runAll();

    const processed: Payment = {
      id: "pay_1",
      orderId: ORDER_ID,
      status: "APPROVED",
      amountCents: 14900,
      createdAt: "2026-01-01T10:00:00.000Z",
      processedAt: "2026-01-01T10:00:02.000Z",
    };
    expect(gateway.findPayment("pay_1")).toEqual(processed);
    expect(webhooks.sent).toEqual([
      {
        event: { id: "evt_1", type: "payment.approved", occurredAt: processed.processedAt, data: processed },
        traceparent: TRACEPARENT,
      },
    ]);
  });

  it("final 0002: DECLINED com o motivo e webhook payment.declined", async () => {
    const { gateway, scheduler, webhooks } = makeGateway();
    gateway.createPayment("payment:1", paymentInput("0002"));

    await scheduler.runAll();

    expect(gateway.findPayment("pay_1")).toMatchObject({ status: "DECLINED", reason: DECLINE_REASON });
    expect(webhooks.sent.map((s) => s.event.type)).toEqual(["payment.declined"]);
    expect(webhooks.sent[0]!.traceparent).toBeUndefined();
  });

  it("replay com a mesma chave e corpo: estado atual, sem novo processamento nem webhook", async () => {
    const { gateway, scheduler, webhooks } = makeGateway();
    gateway.createPayment("payment:1", paymentInput());
    await scheduler.runAll();

    const replay = gateway.createPayment("payment:1", paymentInput());

    expect(replay).toMatchObject({ kind: "accepted", replayed: true, resource: { id: "pay_1", status: "APPROVED" } });
    expect(scheduler.tasks).toEqual([]);
    expect(webhooks.sent).toHaveLength(1);
  });

  it("mesma chave com outro corpo: conflito, nada criado", () => {
    const { gateway, scheduler } = makeGateway();
    gateway.createPayment("payment:1", paymentInput("0001"));

    expect(gateway.createPayment("payment:1", paymentInput("0002"))).toEqual({ kind: "idempotency_conflict" });
    expect(gateway.findPayment("pay_2")).toBeNull();
    expect(scheduler.tasks).toHaveLength(1);
  });

  it("final 0003: indisponível nas duas primeiras tentativas da chave, aceito na 3ª", () => {
    const { gateway, scheduler } = makeGateway();

    expect(gateway.createPayment("payment:1", paymentInput("0003")).kind).toBe("unavailable");
    expect(gateway.createPayment("payment:1", paymentInput("0003")).kind).toBe("unavailable");
    expect(scheduler.tasks).toEqual([]);

    expect(gateway.createPayment("payment:1", paymentInput("0003"))).toMatchObject({
      kind: "accepted",
      replayed: false,
    });
  });

  it("final 0003: as tentativas contam por chave", () => {
    const { gateway } = makeGateway();
    gateway.createPayment("payment:1", paymentInput("0003"));
    gateway.createPayment("payment:1", paymentInput("0003"));

    expect(gateway.createPayment("payment:2", paymentInput("0003")).kind).toBe("unavailable");
  });

  it("final 0004: sempre indisponível", () => {
    const { gateway } = makeGateway();
    for (let i = 0; i < 5; i++) {
      expect(gateway.createPayment("payment:1", paymentInput("0004")).kind).toBe("unavailable");
    }
  });

  it("um 503 já registra o corpo da chave: outro corpo depois é conflito", () => {
    const { gateway } = makeGateway();
    gateway.createPayment("payment:1", paymentInput("0004"));

    expect(gateway.createPayment("payment:1", paymentInput("0001")).kind).toBe("idempotency_conflict");
  });

  it("falha aleatória pela taxa configurada", () => {
    expect(makeGateway({ failureRate: 0.5, random: () => 0.49 }).gateway.createPayment("k", paymentInput()).kind)
      .toBe("unavailable");
    expect(makeGateway({ failureRate: 0.5, random: () => 0.5 }).gateway.createPayment("k", paymentInput()).kind)
      .toBe("accepted");
  });
});

describe("PaymentGateway.createRefund", () => {
  async function approvedPayment(card = "0001") {
    const ctx = makeGateway();
    ctx.gateway.createPayment("payment:1", paymentInput(card));
    await ctx.scheduler.runAll();
    ctx.webhooks.sent.length = 0;
    return ctx;
  }

  it("aceita como PENDING e, depois do atraso, SUCCEEDED com webhook refund.succeeded", async () => {
    const { gateway, scheduler, webhooks, clock } = await approvedPayment();

    const result = gateway.createRefund("refund:1", { paymentId: "pay_1", amountCents: 14900 }, TRACEPARENT);
    if (result.kind !== "accepted") throw new Error(`esperava accepted, veio ${result.kind}`);
    const refund: Refund = result.resource;
    expect(refund).toMatchObject({ id: "ref_1", paymentId: "pay_1", orderId: ORDER_ID, status: "PENDING" });
    expect(refund.processedAt).toBeUndefined();

    clock.advance(PROCESSING_DELAY_MS);
    await scheduler.runAll();

    expect(gateway.findRefund("ref_1")).toMatchObject({ status: "SUCCEEDED", processedAt: "2026-01-01T10:00:02.000Z" });
    expect(webhooks.sent).toEqual([
      {
        event: expect.objectContaining({ type: "refund.succeeded", data: gateway.findRefund("ref_1") }) as unknown,
        traceparent: TRACEPARENT,
      },
    ]);
  });

  it("pagamento inexistente, pendente ou recusado → payment_not_found", async () => {
    const pending = makeGateway();
    pending.gateway.createPayment("payment:1", paymentInput());
    const declined = await approvedPayment("0002");

    expect(pending.gateway.createRefund("r", { paymentId: "pay_999", amountCents: 1 }).kind).toBe("payment_not_found");
    expect(pending.gateway.createRefund("r", { paymentId: "pay_1", amountCents: 14900 }).kind).toBe("payment_not_found");
    expect(declined.gateway.createRefund("r", { paymentId: "pay_1", amountCents: 14900 }).kind).toBe("payment_not_found");
  });

  it("valor diferente do total → amount_mismatch com o esperado", async () => {
    const { gateway } = await approvedPayment();

    expect(gateway.createRefund("refund:1", { paymentId: "pay_1", amountCents: 100 })).toEqual({
      kind: "amount_mismatch",
      expectedCents: 14900,
    });
  });

  it("replay devolve o mesmo estorno; outra chave para o mesmo pagamento → já estornado", async () => {
    const { gateway, scheduler } = await approvedPayment();
    const input = { paymentId: "pay_1", amountCents: 14900 };
    gateway.createRefund("refund:1", input);

    expect(gateway.createRefund("refund:1", input)).toMatchObject({ kind: "accepted", replayed: true, resource: { id: "ref_1" } });
    expect(gateway.createRefund("refund:2", input).kind).toBe("payment_already_refunded");
    expect(scheduler.tasks).toHaveLength(1);
  });
});
