import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeCategory } from "@test/factories/make-category";
import { categoryName, slug } from "@test/helpers/value-objects";
import { Category } from "./category.entity";
import { InvalidCategoryParentError } from "@/domain/errors/category.errors";

describe("Category", () => {
  describe("create", () => {
    it("cria a categoria com os dados informados", () => {
      const props = {
        name: categoryName("Camisetas"),
        slug: slug("camisetas"),
        parentId: "category-root",
      };
      const category = Category.create("category-1", props);

      expect(category.id).toBe("category-1");
      expect(category.name).toBe(props.name);
      expect(category.slug).toBe(props.slug);
      expect(category.parentId).toBe("category-root");
      expect(category.isRoot).toBe(false);
    });

    it("é raiz quando parentId é null", () => {
      const category = Category.create("category-1", {
        name: categoryName("Roupas"),
        slug: slug("roupas"),
        parentId: null,
      });
      expect(category.isRoot).toBe(true);
    });
  });

  describe("rename", () => {
    it("troca o nome", () => {
      const category = makeCategory();
      category.rename(categoryName("Camisetas Básicas"));
      expect(category.name.value).toBe("Camisetas Básicas");
    });
  });

  describe("changeSlug", () => {
    it("troca o slug", () => {
      const category = makeCategory();
      category.changeSlug(slug("camisetas-basicas"));
      expect(category.slug.value).toBe("camisetas-basicas");
    });
  });

  describe("moveTo", () => {
    it("move para dentro de outra categoria", () => {
      const category = makeCategory({ parentId: null });
      expectRight(category.moveTo("category-roupas"));

      expect(category.parentId).toBe("category-roupas");
      expect(category.isRoot).toBe(false);
    });

    it("move para a raiz com null", () => {
      const category = makeCategory({ parentId: "category-roupas" });
      expectRight(category.moveTo(null));
      expect(category.isRoot).toBe(true);
    });

    it("não deixa a categoria ser pai de si mesma", () => {
      const category = makeCategory({ parentId: null }, "category-1");

      const error = expectLeft(category.moveTo("category-1"));
      expect(error).toBeInstanceOf(InvalidCategoryParentError);
      expect(category.parentId).toBeNull();
    });
  });
});
