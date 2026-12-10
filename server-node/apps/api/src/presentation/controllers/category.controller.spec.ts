import { beforeEach, describe, expect, it } from "vitest";
import { CreateCategory } from "@/application/use-cases/category/create-category.use-case";
import { DeleteCategory } from "@/application/use-cases/category/delete-category.use-case";
import { LoadCategories } from "@/application/use-cases/category/load-categories.use-case";
import { LoadCategoryById } from "@/application/use-cases/category/load-category-by-id.use-case";
import { LoadCategoryBySlug } from "@/application/use-cases/category/load-category-by-slug.use-case";
import { UpdateCategory } from "@/application/use-cases/category/update-category.use-case";
import { CategoryHierarchyService } from "@/domain/services/category-hierarchy.service";
import { makeCategory } from "@test/factories/make-category";
import { ReplySpy } from "@test/fakes/reply-spy";
import { categoryName, slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { CategoryController } from "./category.controller";

// roupas → camisetas;  acessorios (raiz)
const ROUPAS = "00000000-0000-4000-8000-000000000001";
const CAMISETAS = "00000000-0000-4000-8000-000000000002";
const ACESSORIOS = "00000000-0000-4000-8000-000000000003";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

describe("CategoryController", () => {
  let categories: InMemoryCategoryRepository;
  let spy: ReplySpy;
  let sut: CategoryController;

  beforeEach(() => {
    categories = new InMemoryCategoryRepository([
      makeCategory({ name: categoryName("Roupas"), slug: slug("roupas") }, ROUPAS),
      makeCategory(
        { name: categoryName("Camisetas"), slug: slug("camisetas"), parentId: ROUPAS },
        CAMISETAS,
      ),
      makeCategory({ name: categoryName("Acessórios"), slug: slug("acessorios") }, ACESSORIOS),
    ]);
    spy = new ReplySpy();
    sut = new CategoryController({
      create: new CreateCategory(categories, { generate: () => "category-new" }),
      update: new UpdateCategory(categories, new CategoryHierarchyService()),
      delete: new DeleteCategory(categories),
      list: new LoadCategories(categories),
      findById: new LoadCategoryById(categories),
      findBySlug: new LoadCategoryBySlug(categories),
    });
  });

  describe("list", () => {
    const ids = (list: { id: string }[]) => list.map((c) => c.id);

    it("sem parentId: todas", async () => {
      expect(ids(await sut.list({}))).toEqual([ACESSORIOS, CAMISETAS, ROUPAS]);
    });

    it('"root" vira parentId null: só as raízes', async () => {
      expect(ids(await sut.list({ parentId: "root" }))).toEqual([ACESSORIOS, ROUPAS]);
    });

    it("um id: as filhas diretas", async () => {
      expect(ids(await sut.list({ parentId: ROUPAS }))).toEqual([CAMISETAS]);
    });
  });

  describe("findById / findBySlug", () => {
    it("devolve a categoria apresentada (VOs viram primitivos)", async () => {
      expect(await sut.findById({ id: CAMISETAS }, spy.reply)).toEqual({
        id: CAMISETAS,
        name: "Camisetas",
        slug: "camisetas",
        parentId: ROUPAS,
      });
      expect(await sut.findBySlug({ slug: "roupas" }, spy.reply)).toMatchObject({ id: ROUPAS });
    });

    it.each([
      ["findById", () => sut.findById({ id: MISSING }, spy.reply)],
      ["findBySlug", () => sut.findBySlug({ slug: "calcas" }, spy.reply)],
    ])("%s inexistente → 404 com o code do erro", async (_, call) => {
      await call();

      expect(spy.statusCode).toBe(404);
      expect(spy.body).toMatchObject({ code: "category_not_found" });
    });
  });

  describe("create", () => {
    it("201 com a categoria criada; slug ausente é gerado do nome", async () => {
      await sut.create({ name: "Manga Longa", parentId: CAMISETAS }, spy.reply);

      expect(spy.statusCode).toBe(201);
      expect(spy.body).toEqual({
        id: "category-new",
        name: "Manga Longa",
        slug: "manga-longa",
        parentId: CAMISETAS,
      });
    });

    it("slug em uso → 409", async () => {
      await sut.create({ name: "Outra", slug: "roupas" }, spy.reply);

      expect(spy.statusCode).toBe(409);
      expect(spy.body).toMatchObject({ code: "slug_already_in_use" });
    });

    it("valor inválido → 422 com o field do VO", async () => {
      await sut.create({ name: "Ok", slug: "Não É Slug" }, spy.reply);

      expect(spy.statusCode).toBe(422);
      expect(spy.body).toMatchObject({ code: "invalid_value", field: "Slug" });
    });
  });

  describe("update", () => {
    it("campos ausentes não mudam; parentId null move para a raiz", async () => {
      const body = await sut.update({ id: CAMISETAS }, { parentId: null }, spy.reply);

      expect(body).toEqual({ id: CAMISETAS, name: "Camisetas", slug: "camisetas", parentId: null });
    });

    it("ciclo → 422", async () => {
      await sut.update({ id: ROUPAS }, { parentId: CAMISETAS }, spy.reply);

      expect(spy.statusCode).toBe(422);
      expect(spy.body).toMatchObject({ code: "invalid_category_parent" });
    });
  });

  describe("delete", () => {
    it("204 sem corpo", async () => {
      await sut.delete({ id: ACESSORIOS }, spy.reply);

      expect(spy.statusCode).toBe(204);
      expect(spy.body).toBeUndefined();
      expect(await categories.findById(ACESSORIOS)).toBeNull();
    });

    it("com subcategorias → 409", async () => {
      await sut.delete({ id: ROUPAS }, spy.reply);

      expect(spy.statusCode).toBe(409);
      expect(spy.body).toMatchObject({ code: "category_in_use" });
    });
  });
});
