import { describe, expect, it } from "vitest";
import { makeCategory } from "@test/factories/make-category";
import { categoryName, slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { LoadCategories } from "./load-categories.use-case";

// roupas → camisetas;  acessorios (raiz)
const categories = () =>
  new InMemoryCategoryRepository([
    makeCategory({ name: categoryName("Roupas"), slug: slug("roupas") }, "roupas"),
    makeCategory(
      { name: categoryName("Camisetas"), slug: slug("camisetas"), parentId: "roupas" },
      "camisetas",
    ),
    makeCategory(
      { name: categoryName("Acessórios"), slug: slug("acessorios") },
      "acessorios",
    ),
  ]);

const names = (list: { name: { value: string } }[]) => list.map((c) => c.name.value);

describe("LoadCategories", () => {
  const sut = new LoadCategories(categories());

  it("sem filtro devolve todas, ordenadas por nome", async () => {
    expect(names(await sut.execute())).toEqual(["Acessórios", "Camisetas", "Roupas"]);
  });

  it("parentId null devolve só as raízes", async () => {
    expect(names(await sut.execute({ parentId: null }))).toEqual(["Acessórios", "Roupas"]);
  });

  it("parentId devolve as filhas diretas", async () => {
    expect(names(await sut.execute({ parentId: "roupas" }))).toEqual(["Camisetas"]);
  });
});
