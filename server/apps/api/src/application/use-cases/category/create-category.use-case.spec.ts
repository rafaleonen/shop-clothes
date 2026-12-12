import { beforeEach, describe, expect, it } from "vitest";
import {
  CategoryNotFoundError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { makeCategory } from "@test/factories/make-category";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { CreateCategory } from "./create-category.use-case";

const ids = { generate: () => "category-new" };

describe("CreateCategory", () => {
  let categories: InMemoryCategoryRepository;
  let sut: CreateCategory;

  beforeEach(() => {
    categories = new InMemoryCategoryRepository([makeCategory()]); // raiz "camisetas", category-1
    sut = new CreateCategory(categories, ids);
  });

  it("cria uma categoria raiz e devolve a entidade gravada", async () => {
    const category = expectRight(
      await sut.execute({ name: "Calças", slug: "calcas" }),
    );

    expect(category.id).toBe("category-new");
    expect(category.isRoot).toBe(true);
    const saved = await categories.findById("category-new");
    expect(saved?.name.value).toBe("Calças");
    expect(saved?.slug.value).toBe("calcas");
  });

  it("sem slug, gera a partir do nome", async () => {
    const category = expectRight(
      await sut.execute({ name: "Camisetas Básicas!" }),
    );

    expect(category.slug.value).toBe("camisetas-basicas");
  });

  it("cria dentro de uma categoria existente", async () => {
    const category = expectRight(
      await sut.execute({ name: "Manga longa", parentId: "category-1" }),
    );

    expect(category.parentId).toBe("category-1");
  });

  it("pai inexistente → CategoryNotFoundError, sem gravar", async () => {
    const error = expectLeft(
      await sut.execute({ name: "Manga longa", parentId: "missing" }),
    );

    expect(error).toBeInstanceOf(CategoryNotFoundError);
    expect(categories.items).toHaveLength(1);
  });

  it("slug já usado → SlugAlreadyInUseError, sem gravar", async () => {
    const error = expectLeft(
      await sut.execute({ name: "Outra", slug: "camisetas" }),
    );

    expect(error).toBeInstanceOf(SlugAlreadyInUseError);
    expect(categories.items).toHaveLength(1);
  });

  it.each([
    [{ name: "  ", slug: "ok" }, "CategoryName"],
    [{ name: "Ok", slug: "Não É Slug" }, "Slug"],
    [{ name: "!!!" }, "Slug"], // nome sem nada aproveitável para o slug
  ])("entrada inválida %o → InvalidValueError(%s)", async (input, field) => {
    const error = expectLeft(await sut.execute(input));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field });
    expect(categories.items).toHaveLength(1);
  });
});
