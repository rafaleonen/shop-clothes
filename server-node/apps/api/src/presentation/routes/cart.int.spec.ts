import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "@/main/types";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { makeTestApp } from "@test/helpers/make-test-app";
import { sku } from "@test/helpers/value-objects";
import { InMemoryCartRepository } from "@test/repositories/in-memory-cart.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";

const ANA = "00000000-0000-4000-8000-000000000001";
const BRUNO = "00000000-0000-4000-8000-000000000002";
const SHIRT = "00000000-0000-4000-8000-000000000011";
const PANTS = "00000000-0000-4000-8000-000000000012";
const OLD = "00000000-0000-4000-8000-000000000013";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

// FakeTokenGenerator: "fake-token:<aud>:<sub>".
const store = (sub: string) => ({ authorization: `Bearer fake-token:store:${sub}` });
const ADMIN = { authorization: "Bearer fake-token:admin:00000000-0000-4000-8000-0000000000aa" };

describe("rotas do carrinho", () => {
  let app: App;
  let carts: InMemoryCartRepository;

  beforeEach(async () => {
    carts = new InMemoryCartRepository();
    app = await makeTestApp({
      carts,
      repositories: {
        products: new InMemoryProductRepository([
          makeProduct({}, SHIRT), // 4990
          makeProduct({ sku: sku("CAL-001") }, PANTS),
          makeProduct({ sku: sku("ANT-001"), active: false }, OLD),
        ]),
        stock: new InMemoryStockRepository([makeStockItem({}, SHIRT), makeStockItem({}, PANTS)]),
      },
    });
  });

  afterEach(() => app.close());

  const add = (productId: string, quantity: unknown, sub = ANA) =>
    app.inject({ method: "POST", url: "/cart/items", headers: store(sub), payload: { productId, quantity } });
  const cart = async (sub = ANA) =>
    (await app.inject({ method: "GET", url: "/cart", headers: store(sub) })).json<unknown>();

  it("GET /cart sem carrinho: vazio", async () => {
    expect(await cart()).toEqual({ items: [], totalQuantity: 0 });
  });

  it("POST /cart/items: cria, soma ao mesmo produto e devolve o carrinho inteiro", async () => {
    await add(SHIRT, 2);
    await add(PANTS, 1);
    const res = await add(SHIRT, 1);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      items: [
        { productId: SHIRT, quantity: 3 },
        { productId: PANTS, quantity: 1 },
      ],
      totalQuantity: 4,
    });
  });

  it.each([
    [MISSING, 1, 404, "product_not_found"],
    [OLD, 1, 409, "product_unavailable"],
    [SHIRT, 0, 422, "invalid_value"],
  ])("POST /cart/items %s × %i → %i (%s), sem criar carrinho", async (productId, quantity, status, code) => {
    const res = await add(productId, quantity);

    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ code });
    expect(carts.items).toEqual([]);
  });

  it("POST /cart/items com productId malformado → 400", async () => {
    expect((await add("abc", 1)).statusCode).toBe(400);
  });

  it("PATCH /cart/items/:productId troca a quantidade; fora do carrinho → 404", async () => {
    await add(SHIRT, 2);

    const changed = await app.inject({
      method: "PATCH",
      url: `/cart/items/${SHIRT}`,
      headers: store(ANA),
      payload: { quantity: 5 },
    });
    expect(changed.json()).toEqual({ items: [{ productId: SHIRT, quantity: 5 }], totalQuantity: 5 });

    const missing = await app.inject({
      method: "PATCH",
      url: `/cart/items/${PANTS}`,
      headers: store(ANA),
      payload: { quantity: 1 },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: "cart_line_not_found" });
  });

  it("DELETE /cart/items/:productId tira a linha (idempotente); DELETE /cart → 204", async () => {
    await add(SHIRT, 2);
    await add(PANTS, 1);

    for (let i = 0; i < 2; i++) {
      const res = await app.inject({ method: "DELETE", url: `/cart/items/${SHIRT}`, headers: store(ANA) });
      expect(res.json()).toEqual({ items: [{ productId: PANTS, quantity: 1 }], totalQuantity: 1 });
    }

    const cleared = await app.inject({ method: "DELETE", url: "/cart", headers: store(ANA) });
    expect(cleared.statusCode).toBe(204);
    expect(await cart()).toEqual({ items: [], totalQuantity: 0 });
  });

  it("cada usuário só vê o próprio carrinho", async () => {
    await add(SHIRT, 2, ANA);
    await add(PANTS, 1, BRUNO);

    expect(await cart(BRUNO)).toEqual({ items: [{ productId: PANTS, quantity: 1 }], totalQuantity: 1 });
  });

  it("do carrinho ao pedido: POST /orders usa o carrinho montado pelas rotas e o esvazia", async () => {
    await add(SHIRT, 2);

    const order = await app.inject({
      method: "POST",
      url: "/orders",
      headers: store(ANA),
      payload: { cardLast4: "0001" },
    });

    expect(order.statusCode).toBe(201);
    expect(order.json()).toMatchObject({ totalCents: 9980, items: [{ productId: SHIRT, quantity: 2 }] });
    expect(await cart()).toEqual({ items: [], totalQuantity: 0 });
  });

  it.each([
    ["GET", "/cart"],
    ["POST", "/cart/items"],
    ["PATCH", `/cart/items/${SHIRT}`],
    ["DELETE", `/cart/items/${SHIRT}`],
    ["DELETE", "/cart"],
  ] as const)("%s %s sem token ou com token do painel → 401", async (method, url) => {
    for (const headers of [{}, ADMIN]) {
      const res = await app.inject({ method, url, headers, payload: { productId: SHIRT, quantity: 1 } });
      expect(res.statusCode).toBe(401);
    }
    expect(carts.items).toEqual([]);
  });
});
