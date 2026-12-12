import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeCategory } from "@test/factories/make-category";
import { InvalidCategoryParentError } from "@/domain/errors/category.errors";
import { CategoryHierarchyService } from "./category-hierarchy.service";

const service = new CategoryHierarchyService();

// Árvore: roupas → camisetas → manga-longa;  calcados (raiz)
const roupas = () => makeCategory({ parentId: null }, "roupas");
const camisetas = () => makeCategory({ parentId: "roupas" }, "camisetas");
const mangaLonga = () => makeCategory({ parentId: "camisetas" }, "manga-longa");
const calcados = () => makeCategory({ parentId: null }, "calcados");

describe("CategoryHierarchyService", () => {
  it("move para dentro de outra categoria", () => {
    const category = camisetas();
    expectRight(service.move(category, calcados(), []));
    expect(category.parentId).toBe("calcados");
  });

  it("move para a raiz", () => {
    const category = camisetas();
    expectRight(service.move(category, null, []));
    expect(category.parentId).toBeNull();
    expect(category.isRoot).toBe(true);
  });

  it("aceita mover para um descendente de outro ramo", () => {
    const category = calcados();
    expectRight(service.move(category, mangaLonga(), ["camisetas", "roupas"]));
    expect(category.parentId).toBe("manga-longa");
  });

  it("rejeita mover para dentro de um descendente (ciclo) sem alterar a categoria", () => {
    const category = roupas();

    const error = expectLeft(
      service.move(category, mangaLonga(), ["camisetas", "roupas"]),
    );
    expect(error).toBeInstanceOf(InvalidCategoryParentError);
    expect(error).toMatchObject({ code: "invalid_category_parent" });
    expect(category.parentId).toBeNull();
  });

  it("rejeita mover para dentro do filho direto", () => {
    const category = roupas();
    expectLeft(service.move(category, camisetas(), ["roupas"]));
    expect(category.parentId).toBeNull();
  });

  it("rejeita mover para dentro de si mesma", () => {
    const category = camisetas();
    expectLeft(service.move(category, category, ["roupas"]));
    expect(category.parentId).toBe("roupas");
  });
});
