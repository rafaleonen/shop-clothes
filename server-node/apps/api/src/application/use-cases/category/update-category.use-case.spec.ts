import { beforeEach, describe, expect, it } from "vitest";
import {
  CategoryNotFoundError,
  InvalidCategoryParentError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { CategoryHierarchyService } from "@/domain/services/category-hierarchy.service";
import { makeCategory } from "@test/factories/make-category";
import { expectLeft, expectRight } from "@test/helpers/either";
import { categoryName, slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { UpdateCategory } from "./update-category.use-case";

// Árvore: roupas → camisetas → manga-longa;  calcados (raiz)
const tree = () => [
  makeCategory({ name: categoryName("Roupas"), slug: slug("roupas") }, "roupas"),
  makeCategory(
    { name: categoryName("Camisetas"), slug: slug("camisetas"), parentId: "roupas" },
    "camisetas",
  ),
  makeCategory(
    { name: categoryName("Manga longa"), slug: slug("manga-longa"), parentId: "camisetas" },
    "manga-longa",
  ),
  makeCategory({ name: categoryName("Calçados"), slug: slug("calcados") }, "calcados"),
];

describe("UpdateCategory", () => {
  let categories: InMemoryCategoryRepository;
  let sut: UpdateCategory;

  const stored = (id: string) => categories.findById(id);

  beforeEach(() => {
    categories = new InMemoryCategoryRepository(tree());
    sut = new UpdateCategory(categories, new CategoryHierarchyService());
  });

  it("renomeia e troca o slug, sem mexer no pai", async () => {
    const category = expectRight(
      await sut.execute({ categoryId: "camisetas", name: "Camisas", slug: "camisas" }),
    );

    expect(category.name.value).toBe("Camisas");
    const saved = await stored("camisetas");
    expect(saved?.slug.value).toBe("camisas");
    expect(saved?.parentId).toBe("roupas");
  });

  it("manter o próprio slug não conflita", async () => {
    expectRight(await sut.execute({ categoryId: "camisetas", slug: "camisetas" }));
  });

  it("move para outro ramo", async () => {
    expectRight(await sut.execute({ categoryId: "calcados", parentId: "manga-longa" }));

    expect((await stored("calcados"))?.parentId).toBe("manga-longa");
  });

  it("move para a raiz", async () => {
    expectRight(await sut.execute({ categoryId: "manga-longa", parentId: null }));

    expect((await stored("manga-longa"))?.isRoot).toBe(true);
  });

  it.each([
    ["para dentro de si mesma", "camisetas", "camisetas"],
    ["para dentro de uma filha", "roupas", "camisetas"],
    ["para dentro de um descendente distante", "roupas", "manga-longa"],
  ])("rejeita mover %s (ciclo), sem gravar", async (_, categoryId, parentId) => {
    const error = expectLeft(await sut.execute({ categoryId, parentId }));

    expect(error).toBeInstanceOf(InvalidCategoryParentError);
    expect((await stored(categoryId))?.parentId).toBe(
      categoryId === "roupas" ? null : "roupas",
    );
  });

  it("falha numa parte não grava as outras (nome válido + pai inexistente)", async () => {
    const error = expectLeft(
      await sut.execute({ categoryId: "camisetas", name: "Camisas", parentId: "missing" }),
    );

    expect(error).toBeInstanceOf(CategoryNotFoundError);
    expect((await stored("camisetas"))?.name.value).toBe("Camisetas");
  });

  it("categoria inexistente → CategoryNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ categoryId: "missing", name: "X" }))).toBeInstanceOf(
      CategoryNotFoundError,
    );
  });

  it("slug de outra categoria → SlugAlreadyInUseError", async () => {
    const error = expectLeft(await sut.execute({ categoryId: "camisetas", slug: "roupas" }));

    expect(error).toBeInstanceOf(SlugAlreadyInUseError);
    expect((await stored("camisetas"))?.slug.value).toBe("camisetas");
  });

  it.each([
    [{ name: " " }, "CategoryName"],
    [{ slug: "com espaço" }, "Slug"],
  ])("entrada inválida %o → InvalidValueError(%s)", async (input, field) => {
    const error = expectLeft(await sut.execute({ categoryId: "camisetas", ...input }));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field });
  });
});
