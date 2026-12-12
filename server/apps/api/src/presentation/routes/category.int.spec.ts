import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "@/main/types";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeTestApp } from "@test/helpers/make-test-app";
import { categoryName, slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";

const ROUPAS = "00000000-0000-4000-8000-000000000001";
const CAMISETAS = "00000000-0000-4000-8000-000000000002";
const ACESSORIOS = "00000000-0000-4000-8000-000000000003";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

// FakeTokenGenerator: "fake-token:<aud>:<sub>".
const ADMIN = { authorization: "Bearer fake-token:admin:admin-1" };
const STORE = { authorization: "Bearer fake-token:store:customer-1" };

const json = (id: string, name: string, slugValue: string, parentId: string | null) => ({
  id,
  name,
  slug: slugValue,
  parentId,
});

describe("rotas de categorias", () => {
  let app: App;
  let categories: InMemoryCategoryRepository;

  beforeEach(async () => {
    // roupas → camisetas;  acessorios (raiz)
    categories = new InMemoryCategoryRepository([
      makeCategory({ name: categoryName("Roupas"), slug: slug("roupas") }, ROUPAS),
      makeCategory(
        { name: categoryName("Camisetas"), slug: slug("camisetas"), parentId: ROUPAS },
        CAMISETAS,
      ),
      makeCategory(
        { name: categoryName("Acessórios"), slug: slug("acessorios") },
        ACESSORIOS,
      ),
    ]);
    app = await makeTestApp({ repositories: { categories } });
  });

  afterEach(() => app.close());

  describe("GET /categories", () => {
    it("sem filtro: todas, ordenadas por nome", async () => {
      const res = await app.inject({ method: "GET", url: "/categories" });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([
        json(ACESSORIOS, "Acessórios", "acessorios", null),
        json(CAMISETAS, "Camisetas", "camisetas", ROUPAS),
        json(ROUPAS, "Roupas", "roupas", null),
      ]);
    });

    it('parentId=root: só as raízes', async () => {
      const res = await app.inject({ method: "GET", url: "/categories?parentId=root" });

      expect(res.json<{ id: string }[]>().map((c) => c.id)).toEqual([ACESSORIOS, ROUPAS]);
    });

    it("parentId=<id>: as filhas diretas", async () => {
      const res = await app.inject({ method: "GET", url: `/categories?parentId=${ROUPAS}` });

      expect(res.json<{ id: string }[]>().map((c) => c.id)).toEqual([CAMISETAS]);
    });

    it("parentId inválido → 400", async () => {
      const res = await app.inject({ method: "GET", url: "/categories?parentId=abc" });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        code: "VALIDATION_ERROR",
        location: "querystring",
        issues: [{ field: "parentId" }],
      });
    });
  });

  describe("GET /categories/:id e /categories/slug/:slug", () => {
    it("por id (público)", async () => {
      const res = await app.inject({ method: "GET", url: `/categories/${CAMISETAS}` });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual(json(CAMISETAS, "Camisetas", "camisetas", ROUPAS));
    });

    it("por slug (público)", async () => {
      const res = await app.inject({ method: "GET", url: "/categories/slug/roupas" });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: ROUPAS });
    });

    it.each([`/categories/${MISSING}`, "/categories/slug/calcas"])(
      "%s inexistente → 404",
      async (url) => {
        const res = await app.inject({ method: "GET", url });

        expect(res.statusCode).toBe(404);
        expect(res.json()).toMatchObject({ code: "category_not_found" });
      },
    );

    it("id que não é uuid → 400 (não chega ao banco)", async () => {
      const res = await app.inject({ method: "GET", url: "/categories/abc" });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        code: "VALIDATION_ERROR",
        location: "params",
        issues: [{ field: "id" }],
      });
    });
  });

  describe("rotas de admin", () => {
    it.each([
      ["POST", "/categories", { name: "Calças" }],
      ["PATCH", `/categories/${CAMISETAS}`, { name: "Camisas" }],
      ["DELETE", `/categories/${ACESSORIOS}`, undefined],
    ] as const)("%s %s sem token ou com token da loja → 401, sem alterar nada", async (method, url, payload) => {
      for (const headers of [{}, STORE]) {
        const res = await app.inject({ method, url, headers, ...(payload && { payload }) });
        expect(res.statusCode).toBe(401);
      }
      expect(categories.items).toHaveLength(3);
      expect((await categories.findById(CAMISETAS))?.name.value).toBe("Camisetas");
    });
  });

  describe("POST /categories (admin)", () => {
    it("cria dentro de uma categoria, gerando o slug do nome → 201", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/categories",
        headers: ADMIN,
        payload: { name: "Manga Longa", parentId: CAMISETAS },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json<{ id: string }>();
      expect(body).toMatchObject({ name: "Manga Longa", slug: "manga-longa", parentId: CAMISETAS });
      expect(await categories.findById(body.id)).not.toBeNull();
    });

    it("slug já usado → 409", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/categories",
        headers: ADMIN,
        payload: { name: "Outra", slug: "roupas" },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: "slug_already_in_use" });
    });

    it("pai inexistente → 404", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/categories",
        headers: ADMIN,
        payload: { name: "Órfã", parentId: MISSING },
      });

      expect(res.statusCode).toBe(404);
    });

    it("slug inválido → 422 com o field", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/categories",
        headers: ADMIN,
        payload: { name: "Ok", slug: "Não É Slug" },
      });

      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: "invalid_value", field: "Slug" });
    });

    it("sem name → 400", async () => {
      const res = await app.inject({ method: "POST", url: "/categories", headers: ADMIN, payload: {} });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        code: "VALIDATION_ERROR",
        location: "body",
        issues: [{ field: "name" }],
      });
      expect(categories.items).toHaveLength(3);
    });
  });

  describe("PATCH /categories/:id (admin)", () => {
    it("renomeia e move para a raiz → 200", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/categories/${CAMISETAS}`,
        headers: ADMIN,
        payload: { name: "Camisas", parentId: null },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual(json(CAMISETAS, "Camisas", "camisetas", null));
    });

    it("mover para dentro de uma filha (ciclo) → 422", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/categories/${ROUPAS}`,
        headers: ADMIN,
        payload: { parentId: CAMISETAS },
      });

      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: "invalid_category_parent" });
      expect((await categories.findById(ROUPAS))?.parentId).toBeNull();
    });

    it("inexistente → 404", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/categories/${MISSING}`,
        headers: ADMIN,
        payload: { name: "X" },
      });

      expect(res.statusCode).toBe(404);
    });
  });

  describe("DELETE /categories/:id (admin)", () => {
    it("categoria vazia → 204", async () => {
      const res = await app.inject({
        method: "DELETE",
        url: `/categories/${ACESSORIOS}`,
        headers: ADMIN,
      });

      expect(res.statusCode).toBe(204);
      expect(res.body).toBe("");
      expect(await categories.findById(ACESSORIOS)).toBeNull();
    });

    it("com subcategorias → 409", async () => {
      const res = await app.inject({ method: "DELETE", url: `/categories/${ROUPAS}`, headers: ADMIN });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: "category_in_use" });
    });

    it("com produtos → 409", async () => {
      new InMemoryProductRepository([makeProduct({ categoryId: ACESSORIOS })], categories);

      const res = await app.inject({
        method: "DELETE",
        url: `/categories/${ACESSORIOS}`,
        headers: ADMIN,
      });

      expect(res.statusCode).toBe(409);
      expect(await categories.findById(ACESSORIOS)).not.toBeNull();
    });

    it("inexistente → 404", async () => {
      const res = await app.inject({ method: "DELETE", url: `/categories/${MISSING}`, headers: ADMIN });

      expect(res.statusCode).toBe(404);
    });
  });
});
