import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "@/app";
import { silentLogger } from "@/test-support/fakes";
import { makeGateway } from "@/test-support/make-gateway";

const ORDER_ID = "0193a000-0000-7000-8000-0000000000aa";
const codeOf = (res: request.Response) => (res.body as { code?: string }).code;
const payment = (cardLast4 = "0001") => ({ orderId: ORDER_ID, amountCents: 14900, cardLast4 });

function setup() {
  const ctx = makeGateway();
  const app = createApp({ gateway: ctx.gateway, logger: silentLogger, latencyMs: 0, retryAfterSeconds: 2 });
  return { ...ctx, app };
}

describe("POST /payments", () => {
  it("202 com o pagamento PENDING", async () => {
    const { app } = setup();

    const res = await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment());

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ id: "pay_1", orderId: ORDER_ID, status: "PENDING", amountCents: 14900 });
    expect(res.headers["idempotent-replayed"]).toBeUndefined();
  });

  it("replay: 202 com o estado atual e Idempotent-Replayed: true", async () => {
    const { app, scheduler } = setup();
    await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment());
    await scheduler.runAll();

    const res = await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment());

    expect(res.status).toBe(202);
    expect(res.headers["idempotent-replayed"]).toBe("true");
    expect(res.body).toMatchObject({ id: "pay_1", status: "APPROVED" });
  });

  it("409 com a mesma chave e outro corpo", async () => {
    const { app } = setup();
    await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment("0001"));

    const res = await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment("0002"));

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ code: "IDEMPOTENCY_KEY_REUSED", message: expect.any(String) as unknown });
  });

  it("503 com Retry-After quando o gateway está fora do ar (final 0004)", async () => {
    const { app } = setup();

    const res = await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment("0004"));

    expect(res.status).toBe(503);
    expect(res.headers["retry-after"]).toBe("2");
    expect(codeOf(res)).toBe("GATEWAY_UNAVAILABLE");
  });

  it.each([
    ["sem Idempotency-Key", undefined, payment()],
    ["Idempotency-Key acima de 255", "k".repeat(256), payment()],
    ["orderId não uuid", "k", { ...payment(), orderId: "x" }],
    ["amountCents zero", "k", { ...payment(), amountCents: 0 }],
    ["amountCents fracionado", "k", { ...payment(), amountCents: 1.5 }],
    ["cardLast4 com 3 dígitos", "k", { ...payment(), cardLast4: "123" }],
    ["campo extra", "k", { ...payment(), cvv: "123" }],
  ])("400 VALIDATION_ERROR: %s", async (_case, key, body) => {
    const { app } = setup();
    const req = request(app).post("/payments");
    if (key !== undefined) void req.set("Idempotency-Key", key);

    const res = await req.send(body);

    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe("VALIDATION_ERROR");
  });

  it("400 com JSON malformado", async () => {
    const { app } = setup();

    const res = await request(app)
      .post("/payments")
      .set("Idempotency-Key", "k")
      .set("Content-Type", "application/json")
      .send("{oops");

    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe("VALIDATION_ERROR");
  });
});

describe("GET /payments/:id", () => {
  it("200 com o estado atual; 404 se não existe", async () => {
    const { app } = setup();
    await request(app).post("/payments").set("Idempotency-Key", "payment:1").send(payment());

    const found = await request(app).get("/payments/pay_1");
    const missing = await request(app).get("/payments/pay_999");

    expect(found.status).toBe(200);
    expect(found.body).toMatchObject({ id: "pay_1", status: "PENDING" });
    expect(missing.status).toBe(404);
    expect(codeOf(missing)).toBe("PAYMENT_NOT_FOUND");
  });
});

describe("POST /refunds", () => {
  async function withApprovedPayment(card = "0001") {
    const ctx = setup();
    await request(ctx.app).post("/payments").set("Idempotency-Key", "payment:1").send(payment(card));
    await ctx.scheduler.runAll();
    return ctx;
  }

  it("202 com o estorno PENDING; GET /refunds/:id depois do processamento", async () => {
    const { app, scheduler } = await withApprovedPayment();

    const res = await request(app)
      .post("/refunds")
      .set("Idempotency-Key", "refund:1")
      .send({ paymentId: "pay_1", amountCents: 14900 });
    await scheduler.runAll();
    const found = await request(app).get("/refunds/ref_1");

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ id: "ref_1", paymentId: "pay_1", status: "PENDING" });
    expect(found.body).toMatchObject({ id: "ref_1", status: "SUCCEEDED" });
  });

  it("404 com pagamento inexistente ou recusado", async () => {
    const { app } = await withApprovedPayment("0002");

    const declined = await request(app).post("/refunds").set("Idempotency-Key", "r1").send({ paymentId: "pay_1", amountCents: 14900 });
    const missing = await request(app).post("/refunds").set("Idempotency-Key", "r2").send({ paymentId: "pay_9", amountCents: 14900 });

    expect(declined.status).toBe(404);
    expect(codeOf(declined)).toBe("PAYMENT_NOT_FOUND");
    expect(missing.status).toBe(404);
  });

  it("400 com valor parcial", async () => {
    const { app } = await withApprovedPayment();

    const res = await request(app).post("/refunds").set("Idempotency-Key", "r1").send({ paymentId: "pay_1", amountCents: 100 });

    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe("VALIDATION_ERROR");
  });

  it("409 PAYMENT_ALREADY_REFUNDED com outra chave para o mesmo pagamento", async () => {
    const { app } = await withApprovedPayment();
    const body = { paymentId: "pay_1", amountCents: 14900 };
    await request(app).post("/refunds").set("Idempotency-Key", "refund:1").send(body);

    const replay = await request(app).post("/refunds").set("Idempotency-Key", "refund:1").send(body);
    const other = await request(app).post("/refunds").set("Idempotency-Key", "refund:2").send(body);

    expect(replay.status).toBe(202);
    expect(replay.headers["idempotent-replayed"]).toBe("true");
    expect(other.status).toBe(409);
    expect(codeOf(other)).toBe("PAYMENT_ALREADY_REFUNDED");
  });

  it("GET /refunds/:id inexistente → 404 REFUND_NOT_FOUND", async () => {
    const { app } = setup();

    const res = await request(app).get("/refunds/ref_9");

    expect(res.status).toBe(404);
    expect(codeOf(res)).toBe("REFUND_NOT_FOUND");
  });
});

describe("app", () => {
  it("rota desconhecida → 404 NOT_FOUND; /health → 200", async () => {
    const { app } = setup();

    expect(codeOf(await request(app).get("/nada"))).toBe("NOT_FOUND");
    expect((await request(app).get("/health")).status).toBe(200);
  });
});
