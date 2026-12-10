import { describe, expect, it } from "vitest";
import { StockItemNotFoundError } from "@/domain/errors/stock.errors";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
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
