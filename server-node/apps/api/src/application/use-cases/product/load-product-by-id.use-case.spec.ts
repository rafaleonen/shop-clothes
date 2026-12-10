import { describe, expect, it } from "vitest";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import { makeProduct } from "@test/factories/make-product";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeStockItem } from "@test/factories/make-stock-item";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { LoadProductById } from "./load-product-by-id.use-case";

describe("LoadProductById", () => {
  const sut = new LoadProductById(
    new InMemoryProductRepository([makeProduct({ active: false }, "product-1")]),
    new InMemoryStockRepository([makeStockItem({}, "product-1")]),
  );

  it("devolve o produto, mesmo inativo (e fora de estoque, apesar do saldo)", async () => {
    const { product, inStock } = expectRight(await sut.execute({ productId: "product-1" }));

    expect(product.sku.value).toBe("CAM-001");
    expect(product.isActive).toBe(false);
    expect(inStock).toBe(false);
  });

  it("inexistente → ProductNotFoundError", async () => {
    const error = expectLeft(await sut.execute({ productId: "missing" }));

    expect(error).toBeInstanceOf(ProductNotFoundError);
    expect(error).toMatchObject({ code: "product_not_found", kind: "not_found" });
  });
});
