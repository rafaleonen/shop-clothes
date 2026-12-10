import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import type { App } from "@/main/types";
import { makeCart, makeCartLines } from "@test/factories/make-cart";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeTestApp } from "@test/helpers/make-test-app";
import { stockLevel } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryOrderRepository } from "@test/repositories/in-memory-order.repository";
import { InMemoryOutboxRepository } from "@test/repositories/in-memory-outbox.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";

const ANA = "00000000-0000-4000-8000-000000000001";
const BRUNO = "00000000-0000-4000-8000-000000000002";
const SHIRT = "00000000-0000-4000-8000-000000000011";
const ANA_ORDER = "00000000-0000-4000-8000-000000000021";
const BRUNO_ORDER = "00000000-0000-4000-8000-000000000022";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

// FakeTokenGenerator: "fake-token:<aud>:<sub>".
const store = (sub: string) => ({ authorization: `Bearer fake-token:store:${sub}` });
const ADMIN = { authorization: "Bearer fake-token:admin:00000000-0000-4000-8000-0000000000aa" };

const existingOrder = (userId: string, id: string, placedAt: string, itemId: string) =>
  makeOrder(
    {
      userId,
      placedAt: new Date(placedAt),
      lines: makeOrderLines([makeOrderItem({ productId: SHIRT }, itemId)]),
    },
    id,
  );

describe("rotas de pedidos", () => {
  let app: App;
  let carts: InMemoryCartRepository;
  let orders: InMemoryOrderRepository;
  let stock: InMemoryStockRepository;
  let outbox: InMemoryOutboxRepository;

  beforeEach(async () => {
    carts = new InMemoryCartRepository([
      makeCart({ lines: makeCartLines([[SHIRT, 2]]) }, ANA),
    ]);
    orders = new InMemoryOrderRepository([
      existingOrder(ANA, ANA_ORDER, "2025-12-01T10:00:00Z", "00000000-0000-4000-8000-000000000031"),
      existingOrder(BRUNO, BRUNO_ORDER, "2025-12-02T10:00:00Z", "00000000-0000-4000-8000-000000000032"),
    ]);
    stock = new InMemoryStockRepository([makeStockItem({ onHand: stockLevel(2) }, SHIRT)]);
    outbox = new InMemoryOutboxRepository();
    app = await makeTestApp({
      carts,
      repositories: {
        products: new InMemoryProductRepository([makeProduct({}, SHIRT)]),
        orders,
        stock,
        outbox,
      },
    });
  });

  afterEach(() => app.close());

  /** Ids dos itens de uma resposta paginada (`{ items, pageSize, nextCursor }`). */
  const ids = (body: { items: { id: string }[] }) => body.items.map((x) => x.id);

  describe("POST /orders (loja)", () => {
    const checkout = (cardLast4: unknown = "0001", sub = ANA) =>
      app.inject({ method: "POST", url: "/orders", headers: store(sub), payload: { cardLast4 } });

    it("checkout do carrinho → 201; reserva, outbox e carrinho vazio", async () => {
      const res = await checkout();

      expect(res.statusCode).toBe(201);
      const order = res.json<{ id: string }>();
      expect(order).toMatchObject({ userId: ANA, status: "PENDING", totalCents: 9980, cardLast4: "0001" });
      expect((await stock.findByProduct(SHIRT))?.reserved.value).toBe(2); // todo o disponível
      expect(outbox.items).toMatchObject([{ type: "order.created", aggregateId: order.id }]);
      expect(await carts.findByUserId(ANA)).toBeNull();

      const mine = await app.inject({ method: "GET", url: "/orders/me", headers: store(ANA) });
      expect(ids(mine.json())).toEqual([order.id, ANA_ORDER]);
    });

    it.each([
      ["carrinho vazio", () => carts.delete(ANA), 422, "empty_cart"],
      [
        "sem estoque",
        () => stock.update(makeStockItem({ onHand: stockLevel(1) }, SHIRT)),
        409,
        "insufficient_stock",
      ],
    ])("%s → %i (%s), sem gravar", async (_, arrange, status, code) => {
      await arrange();

      const res = await checkout();

      expect(res.statusCode).toBe(status);
      expect(res.json()).toMatchObject({ code });
      expect(orders.items).toHaveLength(2);
      expect(outbox.items).toEqual([]);
    });

    it("cartão fora do formato → 422 com field", async () => {
      const res = await checkout("12ab");

      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: "invalid_value", field: "CardLast4" });
    });

    describe("Idempotency-Key", () => {
      const checkoutWithKey = (key: string, cardLast4 = "0001") =>
        app.inject({
          method: "POST",
          url: "/orders",
          headers: { ...store(ANA), "idempotency-key": key },
          payload: { cardLast4 },
        });

      it("repetir com a mesma chave → 201 com o mesmo pedido e Idempotent-Replayed, sem outro pedido", async () => {
        const first = await checkoutWithKey("checkout-1");
        expect(first.statusCode).toBe(201);
        expect(first.headers).not.toHaveProperty("idempotent-replayed");

        const again = await checkoutWithKey("checkout-1");

        expect(again.statusCode).toBe(201);
        expect(again.headers["idempotent-replayed"]).toBe("true");
        expect(again.json()).toEqual(first.json());
        expect(orders.items).toHaveLength(3); // os 2 existentes + 1
        expect(outbox.items).toHaveLength(1);
      });

      it("mesma chave com outro cartão → 422 (idempotency_key_reused)", async () => {
        await checkoutWithKey("checkout-1");

        const res = await checkoutWithKey("checkout-1", "0002");

        expect(res.statusCode).toBe(422);
        expect(res.json()).toMatchObject({ code: "idempotency_key_reused" });
      });

      it("chave vazia → 400 no header", async () => {
        const res = await checkoutWithKey("");

        expect(res.statusCode).toBe(400);
        expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR", location: "headers" });
      });
    });

    it("sem cardLast4 → 400", async () => {
      const res = await app.inject({ method: "POST", url: "/orders", headers: store(ANA), payload: {} });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR", location: "body" });
    });
  });

  describe("pedidos do usuário logado", () => {
    it("GET /orders/me: só os dele", async () => {
      const res = await app.inject({ method: "GET", url: "/orders/me", headers: store(ANA) });

      expect(res.statusCode).toBe(200);
      expect(ids(res.json())).toEqual([ANA_ORDER]);
      expect(res.json()).toMatchObject({ pageSize: 10, nextCursor: null });
    });

    it("GET /orders/me?status= filtra; status desconhecido → 400", async () => {
      const paid = await app.inject({ method: "GET", url: "/orders/me?status=PAID", headers: store(ANA) });
      expect(paid.json()).toMatchObject({ items: [], nextCursor: null });

      const bad = await app.inject({ method: "GET", url: "/orders/me?status=LOST", headers: store(ANA) });
      expect(bad.statusCode).toBe(400);
    });

    it("GET /orders/me/:id: o próprio → 200; o de outro → 404", async () => {
      const own = await app.inject({ method: "GET", url: `/orders/me/${ANA_ORDER}`, headers: store(ANA) });
      expect(own.statusCode).toBe(200);
      expect(own.json()).toMatchObject({ id: ANA_ORDER, items: [{ productId: SHIRT }] });

      const other = await app.inject({ method: "GET", url: `/orders/me/${BRUNO_ORDER}`, headers: store(ANA) });
      expect(other.statusCode).toBe(404);
    });
  });

  describe("painel (admin)", () => {
    it("GET /orders: todos, do mais recente; filtra por userId e status", async () => {
      const all = await app.inject({ method: "GET", url: "/orders", headers: ADMIN });
      expect(all.statusCode).toBe(200);
      expect(ids(all.json())).toEqual([BRUNO_ORDER, ANA_ORDER]);

      const first = await app.inject({ method: "GET", url: "/orders?pageSize=1", headers: ADMIN });
      const { nextCursor } = first.json<{ nextCursor: string }>();
      expect(ids(first.json())).toEqual([BRUNO_ORDER]);

      const second = await app.inject({
        method: "GET",
        url: `/orders?pageSize=1&cursor=${nextCursor}`,
        headers: ADMIN,
      });
      expect(ids(second.json())).toEqual([ANA_ORDER]);
      expect(second.json()).toMatchObject({ nextCursor: null });

      const ana = await app.inject({ method: "GET", url: `/orders?userId=${ANA}`, headers: ADMIN });
      expect(ids(ana.json())).toEqual([ANA_ORDER]);

      const paid = await app.inject({ method: "GET", url: `/orders?status=${OrderStatusEnum.Paid}`, headers: ADMIN });
      expect(paid.json()).toMatchObject({ items: [], nextCursor: null });
    });

    it("GET /orders/:id de qualquer cliente; inexistente → 404; id malformado → 400", async () => {
      const found = await app.inject({ method: "GET", url: `/orders/${BRUNO_ORDER}`, headers: ADMIN });
      expect(found.json()).toMatchObject({ id: BRUNO_ORDER, userId: BRUNO });

      const missing = await app.inject({ method: "GET", url: `/orders/${MISSING}`, headers: ADMIN });
      expect(missing.statusCode).toBe(404);

      const bad = await app.inject({ method: "GET", url: "/orders/abc", headers: ADMIN });
      expect(bad.statusCode).toBe(400);
    });
  });

  describe("histórico de status", () => {
    /** Faz o checkout da Ana e devolve o id do pedido (com o PENDING no histórico). */
    const placeAnaOrder = async () => {
      const res = await app.inject({
        method: "POST",
        url: "/orders",
        headers: store(ANA),
        payload: { cardLast4: "0001" },
      });
      return res.json<{ id: string; placedAt: string }>();
    };

    it("GET /orders/me/:id/history: a linha do tempo do pedido", async () => {
      const order = await placeAnaOrder();

      const res = await app.inject({ method: "GET", url: `/orders/me/${order.id}/history`, headers: store(ANA) });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([{ status: "PENDING", reason: null, occurredAt: order.placedAt }]);
    });

    it("GET /orders/me/:id/history de outro usuário ou inexistente → 404", async () => {
      const order = await placeAnaOrder();

      for (const url of [`/orders/me/${order.id}/history`, `/orders/me/${MISSING}/history`]) {
        const res = await app.inject({ method: "GET", url, headers: store(BRUNO) });
        expect(res.statusCode).toBe(404);
        expect(res.json()).toMatchObject({ code: "order_not_found" });
      }
    });

    it("GET /orders/:id/history (painel): qualquer pedido; sem histórico → lista vazia", async () => {
      const order = await placeAnaOrder();

      const placed = await app.inject({ method: "GET", url: `/orders/${order.id}/history`, headers: ADMIN });
      expect(placed.json()).toHaveLength(1);

      // Pedido restaurado direto (sem checkout por aqui): existe, mas sem linhas.
      const restored = await app.inject({ method: "GET", url: `/orders/${BRUNO_ORDER}/history`, headers: ADMIN });
      expect(restored.statusCode).toBe(200);
      expect(restored.json()).toEqual([]);
    });

    it("id malformado → 400", async () => {
      const res = await app.inject({ method: "GET", url: "/orders/me/abc/history", headers: store(ANA) });

      expect(res.statusCode).toBe(400);
    });
  });

  describe("audiences", () => {
    it.each([
      ["POST", "/orders"],
      ["GET", "/orders/me"],
      ["GET", `/orders/me/${ANA_ORDER}`],
      ["GET", `/orders/me/${ANA_ORDER}/history`],
    ] as const)("%s %s sem token ou com token do painel → 401", async (method, url) => {
      for (const headers of [{}, ADMIN]) {
        const res = await app.inject({ method, url, headers, payload: { cardLast4: "0001" } });
        expect(res.statusCode).toBe(401);
      }
      expect(orders.items).toHaveLength(2);
    });

    it.each(["/orders", `/orders/${ANA_ORDER}`, `/orders/${ANA_ORDER}/history`])("GET %s sem token ou com token da loja → 401", async (url) => {
      for (const headers of [{}, store(ANA)]) {
        const res = await app.inject({ method: "GET", url, headers });
        expect(res.statusCode).toBe(401);
      }
    });
  });
});
