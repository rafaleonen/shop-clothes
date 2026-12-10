import { describe, expect, it } from "vitest";
import {
  PaymentGatewayUnavailableError,
  PaymentRequestRejectedError,
} from "@/application/errors/payment-gateway.errors";
import { HttpPaymentGateway } from "./http-payment-gateway";

interface Call {
  url: string;
  init: RequestInit;
}

/** fetch falso: devolve a resposta configurada e registra a chamada. */
function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: input instanceof Request ? input.url : input.toString(), init: init ?? {} });
    return Promise.resolve(respond());
  };
  return { calls, fetch: fetch };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const charge = {
  idempotencyKey: "payment:order-1",
  orderId: "order-1",
  amountCents: 9980,
  cardLast4: "0002",
};
const PROCESSED_AT = "2026-12-10T14:59:58.000Z";

const gatewayWith = (respond: () => Response | Promise<Response>) => {
  const fake = fakeFetch(respond);
  return {
    calls: fake.calls,
    gateway: new HttpPaymentGateway({ baseUrl: "http://payment:8081", timeoutMs: 1000, fetch: fake.fetch }),
  };
};

describe("HttpPaymentGateway", () => {
  it("POST /payments com Idempotency-Key e o corpo do contrato", async () => {
    const { gateway, calls } = gatewayWith(() =>
      json(201, { id: "pay-1", orderId: "order-1", status: "APPROVED", amountCents: 9980, processedAt: PROCESSED_AT }),
    );

    await gateway.charge(charge);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("http://payment:8081/payments");
    expect(calls[0]?.init).toMatchObject({
      method: "POST",
      headers: { "idempotency-key": "payment:order-1", "content-type": "application/json" },
    });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      orderId: "order-1",
      amountCents: 9980,
      cardLast4: "0002",
    });
  });

  it("APPROVED → approved com a referência e o processedAt do gateway", async () => {
    const { gateway } = gatewayWith(() =>
      json(201, { id: "pay-1", orderId: "order-1", status: "APPROVED", amountCents: 9980, processedAt: PROCESSED_AT }),
    );

    expect(await gateway.charge(charge)).toEqual({
      status: "approved",
      reference: "pay-1",
      processedAt: new Date(PROCESSED_AT),
    });
  });

  it("DECLINED → declined com o motivo (recusa é resultado, não erro)", async () => {
    const { gateway } = gatewayWith(() =>
      json(201, {
        id: "pay-2",
        orderId: "order-1",
        status: "DECLINED",
        reason: "Sem saldo",
        amountCents: 9980,
        processedAt: PROCESSED_AT,
      }),
    );

    expect(await gateway.charge(charge)).toEqual({
      status: "declined",
      reference: "pay-2",
      reason: "Sem saldo",
      processedAt: new Date(PROCESSED_AT),
    });
  });

  it("POST /refunds com paymentId e valor → referência e processedAt do estorno", async () => {
    const { gateway, calls } = gatewayWith(() =>
      json(201, { id: "refund-1", paymentId: "pay-1", amountCents: 9980, processedAt: PROCESSED_AT }),
    );

    const result = await gateway.refund({
      idempotencyKey: "refund:order-1",
      paymentReference: "pay-1",
      amountCents: 9980,
    });

    expect(result).toEqual({ reference: "refund-1", processedAt: new Date(PROCESSED_AT) });
    expect(calls[0]?.url).toBe("http://payment:8081/refunds");
    expect(calls[0]?.init.headers).toMatchObject({ "idempotency-key": "refund:order-1" });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ paymentId: "pay-1", amountCents: 9980 });
  });

  it.each([500, 502, 503, 429])("%i → PaymentGatewayUnavailableError", async (status) => {
    const { gateway } = gatewayWith(() => json(status, { code: "GATEWAY_UNAVAILABLE", message: "fora" }));

    await expect(gateway.charge(charge)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
  });

  it("sem resposta (rede, timeout) → PaymentGatewayUnavailableError", async () => {
    const { gateway } = gatewayWith(() => Promise.reject(new TypeError("fetch failed")));

    await expect(gateway.charge(charge)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
  });

  it("timeout de verdade: aborta a requisição lenta", async () => {
    const gateway = new HttpPaymentGateway({
      baseUrl: "http://payment:8081",
      timeoutMs: 10,
      fetch: ((_: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(init.signal?.reason as Error);
          });
        })),
    });

    await expect(gateway.charge(charge)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
  });

  it.each([400, 404, 409])("%i → PaymentRequestRejectedError com o status", async (status) => {
    const { gateway } = gatewayWith(() => json(status, { code: "X", message: "não" }));

    const error: unknown = await gateway.charge(charge).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PaymentRequestRejectedError);
    expect(error).toMatchObject({ status });
  });

  it("201 fora do contrato → Error comum (nem indisponível, nem recusada)", async () => {
    const { gateway } = gatewayWith(() => json(201, { status: "MAYBE" }));

    const error: unknown = await gateway.charge(charge).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(error).not.toBeInstanceOf(PaymentRequestRejectedError);
  });
});
