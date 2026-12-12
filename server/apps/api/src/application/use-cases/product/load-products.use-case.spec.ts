import { describe, expect, it } from "vitest";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { categoryName, productName, sku, slug, stockLevel } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { LoadProducts } from "./load-products.use-case";

const products = () =>
  new InMemoryProductRepository([
    makeProduct({ name: productName("Camiseta"), sku: sku("CAM-001") }, "camiseta"),
    makeProduct({ name: productName("Bermuda"), sku: sku("BER-001") }, "bermuda"),
    makeProduct(
      { name: productName("Calça"), sku: sku("CAL-001"), categoryId: "category-2" },
      "calca",
    ),
    makeProduct(
      { name: productName("Antiga"), sku: sku("ANT-001"), active: false },
      "antiga",
    ),
  ]);

const ids = (page: { items: readonly { product: { id: string } }[] }) =>
  page.items.map((p) => p.product.id);

// Só a camiseta tem saldo; a calça tem linha zerada e a bermuda nem tem linha.
const stock = () =>
  new InMemoryStockRepository([
    makeStockItem({}, "camiseta"),
    makeStockItem({ onHand: stockLevel(0) }, "calca"),
  ]);

describe("LoadProducts", () => {
  const sut = new LoadProducts(products().useStock(stock()));

  it("padrão: só os ativos, ordenados por nome, sem próxima página", async () => {
    const page = await sut.execute();

    expect(ids(page)).toEqual(["bermuda", "calca", "camiseta"]);
    expect(page.nextCursor).toBeNull();
  });

  it("sem loadStock: só a disponibilidade (inStock), sem as quantidades", async () => {
    const page = await sut.execute();

    expect(page.items.map((p) => [p.product.id, p.inStock])).toEqual([
      ["bermuda", false], // sem linha em stock
      ["calca", false], // saldo zerado
      ["camiseta", true],
    ]);
    expect(page.items.every((p) => !("stock" in p))).toBe(true);
  });

  it("loadStock: cada item vem também com o saldo (sem linha → stock null)", async () => {
    const page = await sut.execute({ loadStock: true });

    expect(page.items.map((p) => [p.product.id, p.stock, p.inStock])).toEqual([
      ["bermuda", null, false],
      ["calca", { onHand: 0, reserved: 0, available: 0 }, false],
      ["camiseta", { onHand: 10, reserved: 0, available: 10 }, true],
    ]);
  });

  it("segue o cursor (nome, id) até a última página", async () => {
    const first = await sut.execute({ pageSize: 2 });
    expect(ids(first)).toEqual(["bermuda", "calca"]);
    expect(first.nextCursor).toEqual({ name: "Calça", id: "calca" });

    const second = await sut.execute({ cursor: first.nextCursor!, pageSize: 2 });
    expect(ids(second)).toEqual(["camiseta"]);
    expect(second.nextCursor).toBeNull();
  });

  it("filtra pela categoria", async () => {
    expect(ids(await sut.execute({ categoryId: "category-1" }))).toEqual(["bermuda", "camiseta"]);
  });

  it("inativo com saldo → inStock false", async () => {
    const withInactive = new LoadProducts(
      products().useStock(new InMemoryStockRepository([makeStockItem({}, "antiga")])),
    );
    const page = await withInactive.execute({ onlyActive: false });

    expect(page.items.find((p) => p.product.id === "antiga")?.inStock).toBe(false);
  });

  it("onlyActive false inclui os inativos", async () => {
    expect(ids(await sut.execute({ onlyActive: false }))).toEqual([
      "antiga",
      "bermuda",
      "calca",
      "camiseta",
    ]);
  });
});

describe("LoadProducts: categoria e busca", () => {
  const categories = new InMemoryCategoryRepository([
    makeCategory({}, "category-1"), // Camisetas
    makeCategory({ name: categoryName("Calças"), slug: slug("calcas") }, "category-2"),
  ]);
  const catalog = new InMemoryProductRepository(
    [
      makeProduct({ name: productName("Camiseta Branca"), sku: sku("CAM-001") }, "camiseta"),
      makeProduct({ name: productName("Regata Lisa"), sku: sku("REG-001") }, "regata"),
      makeProduct(
        { name: productName("Jeans Skinny"), sku: sku("JEA-001"), categoryId: "category-2" },
        "jeans",
      ),
    ],
    categories,
  ).useStock(stock());
  const sut = new LoadProducts(catalog);

  it("cada item vem com a categoria e a disponibilidade", async () => {
    const page = await sut.execute();

    expect(page.items.map((p) => [p.product.id, p.category?.name, p.inStock])).toEqual([
      ["camiseta", "Camisetas", true],
      ["jeans", "Calças", false],
      ["regata", "Camisetas", false],
    ]);
  });

  it("categoria que não está no repositório → category: null", async () => {
    const page = await new LoadProducts(products()).execute();

    expect(page.items.every((p) => p.category === null)).toBe(true);
  });

  it.each([
    ["nome do produto", "branca", ["camiseta"]],
    ["prefixo de mais de uma palavra", "REG lis", ["regata"]],
    ["nome da categoria", "calças", ["jeans"]],
    ["produto ou categoria", "camis", ["camiseta", "regata"]],
    ["o SKU não entra", "JEA-001", []],
    ["vazio ou só espaços: não filtra", "  ", ["camiseta", "jeans", "regata"]],
  ])("search por %s (%j)", async (_, search, expected) => {
    expect(ids(await sut.execute({ search }))).toEqual(expected);
  });

  it("search combina com a categoria", async () => {
    expect(ids(await sut.execute({ categoryId: "category-1", search: "calças" }))).toEqual([]);
  });
});
