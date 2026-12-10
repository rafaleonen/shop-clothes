import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "@/main/types";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeTestApp } from "@test/helpers/make-test-app";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";

const SHIRT = "00000000-0000-4000-8000-000000000011";
const PANTS = "00000000-0000-4000-8000-000000000012";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

// FakeTokenGenerator: "fake-token:<aud>:<sub>".
const ADMIN = { authorization: "Bearer fake-token:admin:00000000-0000-4000-8000-0000000000aa" };
const STORE = { authorization: "Bearer fake-token:store:00000000-0000-4000-8000-000000000001" };

describe("rotas de estoque", () => {
  let app: App;
  let stock: InMemoryStockRepository;

  beforeEach(async () => {
    stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, SHIRT),
      makeStockItem({ onHand: stockLevel(1) }, PANTS),
    ]);
    app = await makeTestApp({ repositories: { stock } });
  });

  afterEach(() => app.close());

  const adjust = (kind: "restock" | "write-off", quantity: unknown, productId = SHIRT) =>
    app.inject({
      method: "POST",
      url: `/stock/${productId}/${kind}`,
      headers: ADMIN,
      payload: { quantity },
    });

  describe("consulta", () => {
    it("GET /stock/:productId: físico, reservado e disponível", async () => {
      const res = await app.inject({ method: "GET", url: `/stock/${SHIRT}`, headers: ADMIN });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ productId: SHIRT, onHand: 10, reserved: 3, available: 7 });
    });

    it("GET /stock/:productId sem registro → 404; id malformado → 400", async () => {
      const missing = await app.inject({ method: "GET", url: `/stock/${MISSING}`, headers: ADMIN });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ code: "stock_not_found" });

      const bad = await app.inject({ method: "GET", url: "/stock/abc", headers: ADMIN });
      expect(bad.statusCode).toBe(400);
    });

    it("GET /stock?productIds=: na ordem pedida, ignorando os sem estoque", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/stock?productIds=${PANTS},${MISSING},${SHIRT}`,
        headers: ADMIN,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json<{ productId: string }[]>().map((s) => s.productId)).toEqual([PANTS, SHIRT]);
    });

    it.each(["", "?productIds=", "?productIds=abc", `?productIds=${Array(101).fill(SHIRT).join(",")}`])(
      "GET /stock%s → 400",
      async (query) => {
        const res = await app.inject({ method: "GET", url: `/stock${query}`, headers: ADMIN });

        expect(res.statusCode).toBe(400);
        expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR", location: "querystring" });
      },
    );
  });

  describe("ajustes", () => {
    it("restock soma ao físico e grava o movimento", async () => {
      const res = await adjust("restock", 5);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ onHand: 15, reserved: 3, available: 12 });
      expect(stock.movements).toMatchObject([{ productId: SHIRT, type: "ADJUST", quantity: 5 }]);
    });

    it("write-off de todo o disponível → 200; uma unidade a mais → 409, sem mexer no reservado", async () => {
      const over = await adjust("write-off", 8);
      expect(over.statusCode).toBe(409);
      expect(over.json()).toMatchObject({ code: "insufficient_stock" });

      const all = await adjust("write-off", 7);
      expect(all.json()).toMatchObject({ onHand: 3, reserved: 3, available: 0 });
      expect(stock.movements).toMatchObject([{ type: "ADJUST", quantity: -7 }]);
    });

    it.each([
      ["restock", 0, 422],
      ["write-off", 1.5, 422],
      ["restock", "5", 400],
    ] as const)("%s com quantity %j → %i", async (kind, quantity, status) => {
      const res = await adjust(kind, quantity);

      expect(res.statusCode).toBe(status);
      expect(stock.movements).toEqual([]);
    });

    it("produto sem estoque → 404", async () => {
      expect((await adjust("restock", 1, MISSING)).statusCode).toBe(404);
    });
  });

  describe("GET /stock/:productId/movements", () => {
    const movements = (query = "", productId = SHIRT) =>
      app.inject({ method: "GET", url: `/stock/${productId}/movements${query}`, headers: ADMIN });

    it("extrato do mais recente para o mais antigo, paginado pelo cursor", async () => {
      await adjust("restock", 5);
      await adjust("write-off", 2);
      await adjust("restock", 1, PANTS); // outro produto: fora do extrato

      const first = await movements("?pageSize=1");
      expect(first.statusCode).toBe(200);
      const body = first.json<{ items: unknown[]; nextCursor: string }>();
      expect(body).toMatchObject({
        pageSize: 1,
        items: [{ id: 2, type: "ADJUST", quantity: -2, orderId: null, occurredAt: "2026-01-01T10:00:00.000Z" }],
      });

      const second = await movements(`?pageSize=1&cursor=${body.nextCursor}`);
      expect(second.json()).toMatchObject({
        items: [{ id: 1, type: "ADJUST", quantity: 5 }],
        nextCursor: null,
      });
    });

    it("sem movimentos → página vazia; sem estoque → 404; cursor adulterado → 400", async () => {
      expect((await movements()).json()).toEqual({ items: [], pageSize: 10, nextCursor: null });

      const missing = await movements("", MISSING);
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ code: "stock_not_found" });

      const bad = await movements("?cursor=abc");
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toMatchObject({ code: "VALIDATION_ERROR", location: "querystring" });
    });
  });

  it.each([
    ["GET", `/stock/${SHIRT}`],
    ["GET", `/stock?productIds=${SHIRT}`],
    ["GET", `/stock/${SHIRT}/movements`],
    ["POST", `/stock/${SHIRT}/restock`],
    ["POST", `/stock/${SHIRT}/write-off`],
  ] as const)("%s %s sem token ou com token da loja → 401", async (method, url) => {
    for (const headers of [{}, STORE]) {
      const res = await app.inject({ method, url, headers, payload: { quantity: 1 } });
      expect(res.statusCode).toBe(401);
    }
    expect(stock.movements).toEqual([]);
  });
});
