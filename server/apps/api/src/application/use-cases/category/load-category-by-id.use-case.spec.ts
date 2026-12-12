import { beforeEach, describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { makeCategory } from "@test/factories/make-category";
import { expectLeft, expectRight } from "@test/helpers/either";
import { categoryName, slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { LoadCategoryById } from "./load-category-by-id.use-case";

describe("LoadCategoryById", () => {
  let sut: LoadCategoryById;

  beforeEach(() => {
    sut = new LoadCategoryById(
      new InMemoryCategoryRepository([
        makeCategory({ name: categoryName("Roupas"), slug: slug("roupas") }, "roupas"),
        makeCategory(
          {
            name: categoryName("Camisetas"),
            slug: slug("camisetas"),
            parentId: "roupas",
          },
          "camisetas",
        ),
      ]),
    );
  });

  it("devolve a categoria com todos os dados", async () => {
    const category = expectRight(await sut.execute({ categoryId: "camisetas" }));

    expect(category.id).toBe("camisetas");
    expect(category.name.value).toBe("Camisetas");
    expect(category.slug.value).toBe("camisetas");
    expect(category.parentId).toBe("roupas");
  });

  it("inexistente → CategoryNotFoundError com o id na mensagem", async () => {
    const error = expectLeft(await sut.execute({ categoryId: "missing" }));

    expect(error).toBeInstanceOf(CategoryNotFoundError);
    expect(error).toMatchObject({ code: "category_not_found", kind: "not_found" });
    expect(error.message).toContain("missing");
  });
});
