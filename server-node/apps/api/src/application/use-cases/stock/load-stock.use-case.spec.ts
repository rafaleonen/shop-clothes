import { beforeEach, describe, expect, it } from "vitest";
import { StockItemNotFoundError } from "@/domain/errors/stock.errors";
import { makeProduct } from "@test/factories/make-product";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectLeft, expectRight } from "@test/helpers/either";
import { productName, sku, stockLevel } from "@test/helpers/value-objects";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockOverviewReader } from "@test/repositories/in-memory-stock-overview.reader";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { LoadStock } from "./load-stock.use-case";
import { LoadStockByProduct } from "./load-stock-by-product.use-case";
import { LoadStockByProducts } from "./load-stock-by-products.use-case";

const stock = () =>
  new InMemoryStockRepository([makeStockItem({}, "p1"), makeStockItem({}, "p2"), makeStockItem({}, "p3")]);

describe("LoadStockByProduct", () => {
  const sut = new LoadStockByProduct(stock());

  it("devolve o saldo do produto", async () => {
    expect(expectRight(await sut.execute({ productId: "p2" })).productId).toBe("p2");
  });

  it("produto sem estoque → StockItemNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ productId: "nope" }))).toBeInstanceOf(StockItemNotFoundError);
  });
});

describe("LoadStockByProducts", () => {
  const sut = new LoadStockByProducts(stock());
  const ids = async (productIds: string[]) =>
    (await sut.execute({ productIds })).map((s) => s.productId);

  it("na ordem pedida, sem repetir, ignorando produtos sem estoque", async () => {
    expect(await ids(["p3", "nope", "p1", "p3"])).toEqual(["p3", "p1"]);
  });

  it("lista vazia → vazia", async () => {
    expect(await ids([])).toEqual([]);
  });
});

describe("LoadStock", () => {
  let sut: LoadStock;

  beforeEach(() => {
    const products = new InMemoryProductRepository([
      makeProduct({ name: productName("Camiseta Básica"), sku: sku("CAM-001") }, "p1"),
      makeProduct({ name: productName("Calça Jeans"), sku: sku("CAL-001") }, "p2"),
      makeProduct({ name: productName("Moletom"), sku: sku("MOL-001") }, "p3"),
    ]);
    const stock = new InMemoryStockRepository([
      makeStockItem({ onHand: stockLevel(10), reserved: stockLevel(3) }, "p1"),
      makeStockItem({}, "p2"),
      makeStockItem({}, "p3"),
      makeStockItem({}, "orphan"), // sem produto: o LEFT JOIN traz `product: null`
    ]);
    sut = new LoadStock(new InMemoryStockOverviewReader(stock, products));
  });

  const ids = async (input: Parameters<LoadStock["execute"]>[0] = {}) =>
    (await sut.execute(input)).items.map((item) => item.productId);

  it("todos os saldos com o produto, ordenados pelo nome (sem produto primeiro)", async () => {
    const page = await sut.execute();

    expect(page.items.map((item) => item.productId)).toEqual(["orphan", "p2", "p1", "p3"]);
    expect(page.items[0]?.product).toBeNull();
    expect(page.items[2]).toEqual({
      productId: "p1",
      onHand: 10,
      reserved: 3,
      available: 7,
      product: {
        id: "p1",
        sku: "CAM-001",
        name: "Camiseta Básica",
        priceCents: 4990,
        imageUrl: null,
        active: true,
      },
    });
    expect(page.nextCursor).toBeNull();
  });

  it.each([
    ["pelo nome, sem diferenciar maiúsculas", "CAMISETA", ["p1"]],
    ["pelo SKU", "cal-0", ["p2"]],
    ["parte comum a nome e SKU", "ca", ["p2", "p1"]],
    ["sem resultado", "inexistente", []],
  ])("search %s", async (_, search, expected) => {
    expect(await ids({ search })).toEqual(expected);
  });

  it("search vazio ou só espaços = sem filtro", async () => {
    expect(await ids({ search: "   " })).toHaveLength(4);
  });

  it("segue o cursor (nome, id) até a última página", async () => {
    const first = await sut.execute({ pageSize: 3 });
    expect(first.items.map((item) => item.productId)).toEqual(["orphan", "p2", "p1"]);
    expect(first.nextCursor).toEqual({ name: "Camiseta Básica", id: "p1" });

    const second = await sut.execute({ pageSize: 3, cursor: first.nextCursor! });
    expect(second.items.map((item) => item.productId)).toEqual(["p3"]);
    expect(second.nextCursor).toBeNull();
  });
});
