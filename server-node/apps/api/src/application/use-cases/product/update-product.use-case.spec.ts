import { beforeEach, describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { FixedClock } from "@test/fakes/fixed-clock";
import { expectLeft, expectRight } from "@test/helpers/either";
import { slug } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { UpdateProduct } from "./update-product.use-case";

const CREATED = new Date("2026-01-01T10:00:00Z"); // o de makeProduct
const NOW = new Date("2026-03-01T12:00:00Z");

describe("UpdateProduct", () => {
  let products: InMemoryProductRepository;
  let sut: UpdateProduct;

  const stored = () => products.findById("product-1");

  beforeEach(() => {
    const categories = new InMemoryCategoryRepository([
      makeCategory({}, "category-1"),
      makeCategory({ slug: slug("calcas") }, "category-2"),
    ]);
    // Camiseta Básica, CAM-001, R$ 49,90, category-1, ativo
    products = new InMemoryProductRepository([makeProduct()], categories);
    sut = new UpdateProduct(products, categories, new FixedClock(NOW));
  });

  it("atualiza nome, descrição, preço e categoria; mexe só no updatedAt", async () => {
    expectRight(
      await sut.execute({
        productId: "product-1",
        name: "Camiseta Premium",
        description: "  Pima  ",
        priceCents: 5990,
        categoryId: "category-2",
      }),
    );

    const product = await stored();
    expect(product?.name.value).toBe("Camiseta Premium");
    expect(product?.description).toBe("Pima");
    expect(product?.price.cents).toBe(5990);
    expect(product?.categoryId).toBe("category-2");
    expect(product?.sku.value).toBe("CAM-001");
    expect(product?.updatedAt).toEqual(NOW);
    expect(product?.createdAt).toEqual(CREATED);
  });

  it("campos ausentes não mudam", async () => {
    expectRight(await sut.execute({ productId: "product-1", priceCents: 3990 }));

    const product = await stored();
    expect(product?.name.value).toBe("Camiseta Básica");
    expect(product?.categoryId).toBe("category-1");
  });

  it("active false tira de venda; true volta", async () => {
    expectRight(await sut.execute({ productId: "product-1", active: false }));
    expect((await stored())?.isActive).toBe(false);

    expectRight(await sut.execute({ productId: "product-1", active: true }));
    expect((await stored())?.isActive).toBe(true);
  });

  it("categoria inexistente → CategoryNotFoundError, sem gravar nada", async () => {
    const error = expectLeft(
      await sut.execute({ productId: "product-1", name: "Outro", categoryId: "missing" }),
    );

    expect(error).toBeInstanceOf(CategoryNotFoundError);
    expect((await stored())?.name.value).toBe("Camiseta Básica");
  });

  it.each([
    [{ name: "" }, "ProductName"],
    [{ priceCents: -10 }, "Money"],
  ])("entrada inválida %o → InvalidValueError(%s), sem gravar", async (override, field) => {
    const error = expectLeft(await sut.execute({ productId: "product-1", ...override }));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field });
    expect((await stored())?.updatedAt).toEqual(CREATED);
  });

  it("inexistente → ProductNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ productId: "missing", name: "X" }))).toBeInstanceOf(
      ProductNotFoundError,
    );
  });
});
