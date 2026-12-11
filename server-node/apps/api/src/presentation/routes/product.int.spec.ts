import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "@/main/types";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectRight } from "@test/helpers/either";
import { encodeCursor } from "@/presentation/pagination/cursor";
import { makeTestApp } from "@test/helpers/make-test-app";
import { categoryName, productName, sku, slug, stockLevel } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";

const CAMISETAS = "00000000-0000-4000-8000-000000000001";
const CALCAS = "00000000-0000-4000-8000-000000000002";
const CAMISETA = "00000000-0000-4000-8000-000000000011";
const BERMUDA = "00000000-0000-4000-8000-000000000012";
const ANTIGA = "00000000-0000-4000-8000-000000000013";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

// FakeTokenGenerator: "fake-token:<aud>:<sub>".
const ADMIN = { authorization: "Bearer fake-token:admin:admin-1" };
const STORE = { authorization: "Bearer fake-token:store:customer-1" };

describe("rotas de produtos", () => {
  let app: App;
  let products: InMemoryProductRepository;
  let stock: InMemoryStockRepository;

  beforeEach(async () => {
    const categories = new InMemoryCategoryRepository([
      makeCategory({ name: categoryName("Camisetas"), slug: slug("camisetas") }, CAMISETAS),
      makeCategory({ name: categoryName("Calças"), slug: slug("calcas") }, CALCAS),
    ]);
    products = new InMemoryProductRepository(
      [
        makeProduct({ categoryId: CAMISETAS }, CAMISETA), // Camiseta Básica, CAM-001
        makeProduct(
          { categoryId: CALCAS, name: productName("Bermuda"), sku: sku("BER-001") },
          BERMUDA,
        ),
        makeProduct(
          { categoryId: CAMISETAS, name: productName("Antiga"), sku: sku("ANT-001"), active: false },
          ANTIGA,
        ),
      ],
      categories,
    );
    stock = new InMemoryStockRepository();
    app = await makeTestApp({ repositories: { categories, products, stock } });
  });

  afterEach(() => app.close());

  /** Ids dos itens de uma resposta paginada (`{ items, pageSize, nextCursor }`). */
  const ids = (body: { items: { id: string }[] }) => body.items.map((x) => x.id);

  describe("leitura (pública)", () => {
    it("GET /products: só os ativos, ordenados por nome", async () => {
      const res = await app.inject({ method: "GET", url: "/products" });

      expect(res.statusCode).toBe(200);
      expect(ids(res.json())).toEqual([BERMUDA, CAMISETA]);
    });

    it("GET /products: cada item com a categoria (LEFT JOIN)", async () => {
      const res = await app.inject({ method: "GET", url: "/products" });

      expect(res.json<{ items: { category: unknown }[] }>().items.map((x) => x.category)).toEqual([
        { id: CALCAS, name: "Calças", slug: "calcas" },
        { id: CAMISETAS, name: "Camisetas", slug: "camisetas" },
      ]);
    });

    it.each([
      ["?search=bermuda", [BERMUDA]],
      ["?search=camisetas", [CAMISETA]], // a Antiga também é de Camisetas, mas está inativa
      ["?search=CAL", [BERMUDA]], // pela categoria "Calças"
      ["?search=BER-001", []], // o SKU não entra na busca de produtos
      ["?search=  ", [BERMUDA, CAMISETA]], // só espaços: não filtra
      [`?search=calças&categoryId=${CAMISETAS}`, []],
    ])("GET /products%s", async (query, expected) => {
      const res = await app.inject({ method: "GET", url: `/products${encodeURI(query)}` });

      expect(res.statusCode).toBe(200);
      expect(ids(res.json())).toEqual(expected);
    });

    it("GET /products?search= acima de 100 caracteres → 400", async () => {
      const res = await app.inject({ method: "GET", url: `/products?search=${"x".repeat(101)}` });

      expect(res.statusCode).toBe(400);
    });

    it("GET /products sem cursor nem pageSize: até 10, sem próxima página", async () => {
      const res = await app.inject({ method: "GET", url: "/products" });

      expect(res.json()).toMatchObject({ pageSize: 10, nextCursor: null });
    });

    it("pageSize=1: segue o nextCursor até a última página", async () => {
      const first = await app.inject({ method: "GET", url: "/products?pageSize=1" });
      const firstBody = first.json<{ items: { id: string }[]; nextCursor: string }>();
      expect(ids(firstBody)).toEqual([BERMUDA]);
      expect(firstBody.nextCursor).toMatch(/^[A-Za-z0-9_-]+$/); // opaco e seguro na URL

      const second = await app.inject({
        method: "GET",
        url: `/products?pageSize=1&cursor=${firstBody.nextCursor}`,
      });
      expect(second.statusCode).toBe(200);
      expect(ids(second.json())).toEqual([CAMISETA]);
      expect(second.json()).toMatchObject({ nextCursor: null });
    });

    it.each([
      ["pageSize=0", "pageSize"],
      ["pageSize=101", "pageSize"],
      ["pageSize=1.5", "pageSize"],
      ["cursor=nao-e-um-cursor", "cursor"],
      // base64url válido, mas com a chave de outra listagem (pedidos)
      [`cursor=${encodeCursor({ placedAt: "2026-01-01T10:00:00.000Z", id: CAMISETA })}`, "cursor"],
      [`cursor=${encodeCursor({ name: "X", id: "nao-e-uuid" })}`, "cursor"],
    ])("GET /products?%s → 400 em %s", async (query, field) => {
      const res = await app.inject({ method: "GET", url: `/products?${query}` });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        code: "VALIDATION_ERROR",
        location: "querystring",
        issues: [{ field }],
      });
    });

    it("GET /products sem loadStock (ou loadStock=false), sem token: público, só o inStock", async () => {
      expectRight(await stock.create(makeStockItem({ onHand: stockLevel(1) }, CAMISETA)));

      for (const url of ["/products", "/products?loadStock=false"]) {
        const res = await app.inject({ method: "GET", url });
        expect(res.statusCode).toBe(200);
        const items = res.json<{ items: { id: string; inStock: boolean }[] }>().items;
        expect(items.map((p) => [p.id, p.inStock])).toEqual([
          [BERMUDA, false],
          [CAMISETA, true],
        ]);
        for (const item of items) expect(item).not.toHaveProperty("stock");
      }
    });

    it("token admin sem loadStock: também só o inStock (as quantidades são opt-in)", async () => {
      const res = await app.inject({ method: "GET", url: "/products", headers: ADMIN });

      expect(res.statusCode).toBe(200);
      expect(res.json<{ items: object[] }>().items[0]).not.toHaveProperty("stock");
    });

    it.each([
      ["sem token", {}],
      ["com token da loja", STORE],
      ["com token inválido", { authorization: "Bearer lixo" }],
    ])("GET /products?loadStock=true %s → 401", async (_, headers) => {
      const res = await app.inject({ method: "GET", url: "/products?loadStock=true", headers });

      expect(res.statusCode).toBe(401);
    });

    it.each(["1", "sim", ""])("GET /products?loadStock=%j → 400", async (value) => {
      const res = await app.inject({ method: "GET", url: `/products?loadStock=${value}` });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ issues: [{ field: "loadStock" }] });
    });

    it("loadStock=true com token admin: stock e inStock; sem linha em stock ou inativo → false", async () => {
      expectRight(await stock.create(makeStockItem({ onHand: stockLevel(1) }, CAMISETA)));
      expectRight(await stock.create(makeStockItem({}, ANTIGA)));

      const list = await app.inject({ method: "GET", url: "/products?loadStock=true", headers: ADMIN });
      expect(list.statusCode).toBe(200);
      interface Item { id: string; inStock: boolean; stock: unknown }
      expect(list.json<{ items: Item[] }>().items.map((p) => [p.id, p.stock, p.inStock])).toEqual([
        [BERMUDA, null, false],
        [CAMISETA, { onHand: 1, reserved: 0, available: 1 }, true],
      ]);

      const inactive = await app.inject({ method: "GET", url: `/products/${ANTIGA}` });
      expect(inactive.json()).toMatchObject({ active: false, inStock: false });

      const bySku = await app.inject({ method: "GET", url: "/products/sku/cam-001" });
      expect(bySku.json()).toMatchObject({ id: CAMISETA, inStock: true });
    });

    it("GET /products?categoryId=: filtra pela categoria", async () => {
      const res = await app.inject({ method: "GET", url: `/products?categoryId=${CAMISETAS}` });

      expect(ids(res.json())).toEqual([CAMISETA]);
    });

    it("GET /products/:id devolve também o inativo", async () => {
      const res = await app.inject({ method: "GET", url: `/products/${ANTIGA}` });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: ANTIGA, active: false });
    });

    it("GET /products/sku/:sku sem diferenciar maiúsculas", async () => {
      const res = await app.inject({ method: "GET", url: "/products/sku/cam-001" });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: CAMISETA, priceCents: 4990 });
    });

    it.each([`/products/${MISSING}`, "/products/sku/XYZ-999"])("%s inexistente → 404", async (url) => {
      const res = await app.inject({ method: "GET", url });

      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: "product_not_found" });
    });

    it.each(["/products/abc", "/products?categoryId=abc"])("%s → 400", async (url) => {
      const res = await app.inject({ method: "GET", url });

      expect(res.statusCode).toBe(400);
    });
  });

  describe("POST /products (admin)", () => {
    const body = { categoryId: CALCAS, sku: "cal-001", name: "Calça Jeans", priceCents: 12990 };

    it("cria o produto e o saldo zerado → 201", async () => {
      const res = await app.inject({ method: "POST", url: "/products", headers: ADMIN, payload: body });

      expect(res.statusCode).toBe(201);
      const created = res.json<{ id: string }>();
      expect(created).toMatchObject({ sku: "CAL-001", priceCents: 12990, active: true, description: "" });
      expect((await stock.findByProduct(created.id))?.onHand.value).toBe(0);
    });

    it.each([
      [{ sku: "CAM-001" }, 409, "sku_already_in_use"],
      [{ categoryId: MISSING }, 404, "category_not_found"],
      [{ priceCents: -1 }, 422, "invalid_value"],
      [{ sku: "x" }, 422, "invalid_value"],
    ])("%o → %i (%s), sem gravar", async (override, status, code) => {
      const res = await app.inject({
        method: "POST",
        url: "/products",
        headers: ADMIN,
        payload: { ...body, ...override },
      });

      expect(res.statusCode).toBe(status);
      expect(res.json()).toMatchObject({ code });
      expect(products.items).toHaveLength(3);
    });

    it("sem campos obrigatórios → 400", async () => {
      const res = await app.inject({ method: "POST", url: "/products", headers: ADMIN, payload: { name: "X" } });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR", location: "body" });
    });
  });

  describe("PATCH /products/:id (admin)", () => {
    it("muda preço e categoria → 200", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/products/${CAMISETA}`,
        headers: ADMIN,
        payload: { priceCents: 5990, categoryId: CALCAS },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ priceCents: 5990, categoryId: CALCAS, sku: "CAM-001" });
    });

    it("active false tira do catálogo", async () => {
      await app.inject({
        method: "PATCH",
        url: `/products/${CAMISETA}`,
        headers: ADMIN,
        payload: { active: false },
      });

      const list = await app.inject({ method: "GET", url: "/products" });
      expect(ids(list.json())).toEqual([BERMUDA]);
    });

    it("inexistente → 404", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/products/${MISSING}`,
        headers: ADMIN,
        payload: { name: "X" },
      });

      expect(res.statusCode).toBe(404);
    });
  });

  it.each([
    ["POST", "/products", { categoryId: CALCAS, sku: "CAL-001", name: "Calça", priceCents: 1 }],
    ["PATCH", `/products/${CAMISETA}`, { name: "Outro" }],
  ] as const)("%s %s sem token ou com token da loja → 401, sem alterar", async (method, url, payload) => {
    for (const headers of [{}, STORE]) {
      const res = await app.inject({ method, url, headers, payload });
      expect(res.statusCode).toBe(401);
    }
    expect(products.items).toHaveLength(3);
    expect((await products.findById(CAMISETA))?.name.value).toBe("Camiseta Básica");
  });
});
