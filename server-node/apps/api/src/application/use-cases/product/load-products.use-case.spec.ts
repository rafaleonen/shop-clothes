import { describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { productName, sku, stockLevel } from "@test/helpers/value-objects";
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
  const sut = new LoadProducts(products(), stock());

  it("padrão: só os ativos, ordenados por nome, sem próxima página", async () => {
    const page = await sut.execute();

    expect(ids(page)).toEqual(["bermuda", "calca", "camiseta"]);
    expect(page.nextCursor).toBeNull();
  });

  it("cada item vem com a disponibilidade", async () => {
    const page = await sut.execute();

    expect(page.items.map((p) => [p.product.id, p.inStock])).toEqual([
      ["bermuda", false],
      ["calca", false],
      ["camiseta", true],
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

  it("onlyActive false inclui os inativos", async () => {
    expect(ids(await sut.execute({ onlyActive: false }))).toEqual([
      "antiga",
      "bermuda",
      "calca",
      "camiseta",
    ]);
  });
});
