import { describe, expect, it } from "vitest";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import { makeProduct } from "@test/factories/make-product";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeStockItem } from "@test/factories/make-stock-item";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { LoadProductBySku } from "./load-product-by-sku.use-case";

describe("LoadProductBySku", () => {
  const sut = new LoadProductBySku(
    new InMemoryProductRepository([makeProduct()]), // CAM-001
    new InMemoryStockRepository([makeStockItem()]), // 10 disponíveis
  );

  it.each(["CAM-001", " cam-001 "])("encontra pelo SKU normalizado (%j)", async (raw) => {
    expect(expectRight(await sut.execute({ sku: raw }))).toMatchObject({
      product: { id: "product-1" },
      inStock: true,
    });
  });

  it.each(["CAL-001", "x"])("%j → ProductNotFoundError", async (raw) => {
    expect(expectLeft(await sut.execute({ sku: raw }))).toBeInstanceOf(ProductNotFoundError);
  });
});
