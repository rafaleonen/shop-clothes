import { describe, expect, it } from "vitest";
import { makeCategory } from "@test/factories/make-category";
import { categoryName, slug } from "@test/helpers/value-objects";
import { CategoryMapper } from "./category.mapper";

const row = {
  id: "category-2",
  name: "Camisetas",
  slug: "camisetas",
  parentId: "category-1",
};

describe("CategoryMapper", () => {
  describe("toDomain", () => {
    it("monta a categoria a partir da linha", () => {
      const category = CategoryMapper.toDomain(row);

      expect(category.id).toBe("category-2");
      expect(category.name.value).toBe("Camisetas");
      expect(category.slug.value).toBe("camisetas");
      expect(category.parentId).toBe("category-1");
      expect(category.isRoot).toBe(false);
    });

    it("mantém parentId nulo (categoria raiz)", () => {
      const category = CategoryMapper.toDomain({ ...row, parentId: null });

      expect(category.parentId).toBeNull();
      expect(category.isRoot).toBe(true);
    });
  });

  describe("toPersistence", () => {
    it("converte a categoria na linha", () => {
      const category = makeCategory(
        {
          name: categoryName("Calças"),
          slug: slug("calcas"),
          parentId: "category-1",
        },
        "category-3",
      );

      expect(CategoryMapper.toPersistence(category)).toEqual({
        id: "category-3",
        name: "Calças",
        slug: "calcas",
        parentId: "category-1",
      });
    });

    it("grava parentId nulo como null", () => {
      const row = CategoryMapper.toPersistence(makeCategory());

      expect(row.parentId).toBeNull();
    });
  });

  it("ida e volta preserva a linha", () => {
    expect(CategoryMapper.toPersistence(CategoryMapper.toDomain(row))).toEqual(
      row,
    );
  });
});
