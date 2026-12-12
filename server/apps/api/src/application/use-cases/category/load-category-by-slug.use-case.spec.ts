import { beforeEach, describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { makeCategory } from "@test/factories/make-category";
import { expectLeft, expectRight } from "@test/helpers/either";
import { categoryName, slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { LoadCategoryBySlug } from "./load-category-by-slug.use-case";

describe("LoadCategoryBySlug", () => {
  let sut: LoadCategoryBySlug;

  beforeEach(() => {
    sut = new LoadCategoryBySlug(
      new InMemoryCategoryRepository([
        makeCategory(
          {
            name: categoryName("Camisetas Básicas"),
            slug: slug("camisetas-basicas"),
          },
          "category-1",
        ),
      ]),
    );
  });

  it("devolve a categoria do slug", async () => {
    const category = expectRight(await sut.execute({ slug: "camisetas-basicas" }));

    expect(category.id).toBe("category-1");
    expect(category.name.value).toBe("Camisetas Básicas");
  });

  it("inexistente → CategoryNotFoundError com o slug na mensagem", async () => {
    const error = expectLeft(await sut.execute({ slug: "calcas" }));

    expect(error).toBeInstanceOf(CategoryNotFoundError);
    expect(error).toMatchObject({ code: "category_not_found" });
    expect(error.message).toContain("calcas");
  });

  // Não valida com Slug.of: um slug malformado simplesmente não existe (404), não é 422.
  it.each(["Camisetas Básicas", "camisetas--basicas", ""])(
    "slug malformado %j → CategoryNotFoundError, não InvalidValueError",
    async (raw) => {
      expect(expectLeft(await sut.execute({ slug: raw }))).toBeInstanceOf(
        CategoryNotFoundError,
      );
    },
  );

  it("busca exata: não normaliza maiúsculas nem espaços", async () => {
    expectLeft(await sut.execute({ slug: " CAMISETAS-BASICAS " }));
  });
});
