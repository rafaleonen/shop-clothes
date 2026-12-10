import { describe, expect, it } from "vitest";
import {
  CategoryInUseError,
  CategoryNotFoundError,
} from "@/domain/errors/category.errors";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { expectLeft, expectRight } from "@test/helpers/either";
import { slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { DeleteCategory } from "./delete-category.use-case";

const root = () => makeCategory({ slug: slug("roupas") }, "roupas");
const child = () => makeCategory({ parentId: "roupas" }, "camisetas");

describe("DeleteCategory", () => {
  it("apaga uma categoria sem filhas nem produtos", async () => {
    const categories = new InMemoryCategoryRepository([root(), child()]);
    const sut = new DeleteCategory(categories);

    expectRight(await sut.execute({ categoryId: "camisetas" }));

    expect(categories.items.map((c) => c.id)).toEqual(["roupas"]);
  });

  it("com subcategorias → CategoryInUseError(children), sem apagar", async () => {
    const categories = new InMemoryCategoryRepository([root(), child()]);
    const sut = new DeleteCategory(categories);

    const error = expectLeft(await sut.execute({ categoryId: "roupas" }));

    expect(error).toBeInstanceOf(CategoryInUseError);
    expect(error).toMatchObject({ code: "category_in_use", reason: "children" });
    expect(categories.items).toHaveLength(2);
  });

  it("com produtos → CategoryInUseError(products), sem apagar", async () => {
    const categories = new InMemoryCategoryRepository([root()]);
    new InMemoryProductRepository([makeProduct({ categoryId: "roupas" })], categories);
    const sut = new DeleteCategory(categories);

    const error = expectLeft(await sut.execute({ categoryId: "roupas" }));

    expect(error).toMatchObject({ reason: "products" });
    expect(categories.items).toHaveLength(1);
  });

  it("inexistente → CategoryNotFoundError", async () => {
    const sut = new DeleteCategory(new InMemoryCategoryRepository());

    expect(expectLeft(await sut.execute({ categoryId: "missing" }))).toBeInstanceOf(
      CategoryNotFoundError,
    );
  });
});
