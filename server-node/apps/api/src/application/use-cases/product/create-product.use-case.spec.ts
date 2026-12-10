import { beforeEach, describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { CreateProduct, type CreateProductInput } from "./create-product.use-case";

const NOW = new Date("2026-03-01T12:00:00Z");

const input = (override: Partial<CreateProductInput> = {}): CreateProductInput => ({
  categoryId: "category-1",
  sku: " cal-001 ",
  name: "Calça Jeans",
  description: "  Algodão  ",
  priceCents: 12990,
  ...override,
});

describe("CreateProduct", () => {
  let products: InMemoryProductRepository;
  let stock: InMemoryStockRepository;
  let uow: InMemoryUnitOfWork;
  let sut: CreateProduct;

  beforeEach(() => {
    const categories = new InMemoryCategoryRepository([makeCategory({}, "category-1")]);
    products = new InMemoryProductRepository([makeProduct()], categories); // CAM-001
    stock = new InMemoryStockRepository();
    uow = new InMemoryUnitOfWork({ categories, products, stock });
    sut = new CreateProduct(uow, { generate: () => "product-new" }, new FixedClock(NOW));
  });

  it("cria o produto ativo (SKU normalizado, descrição sem espaços) e o saldo zerado", async () => {
    const product = expectRight(await sut.execute(input()));

    expect(product.id).toBe("product-new");
    const saved = await products.findById("product-new");
    expect(saved?.sku.value).toBe("CAL-001");
    expect(saved?.description).toBe("Algodão");
    expect(saved?.price.cents).toBe(12990);
    expect(saved?.isActive).toBe(true);
    expect(saved?.createdAt).toEqual(NOW);

    const balance = await stock.findByProduct("product-new");
    expect(balance?.onHand.value).toBe(0);
    expect(balance?.reserved.value).toBe(0);
    expect(uow.commits).toBe(1);
  });

  it("descrição é opcional", async () => {
    const { description: _, ...withoutDescription } = input();

    expect(expectRight(await sut.execute(withoutDescription)).description).toBe("");
  });

  it("nasce sem imagem quando imageUrl não vem", async () => {
    expectRight(await sut.execute(input()));

    expect((await products.findById("product-new"))?.imageUrl).toBeNull();
  });

  it("grava a imagem recebida (sem espaços nas pontas)", async () => {
    const url = "http://localhost:4566/shop-products/products/img-1.webp";
    expectRight(await sut.execute(input({ imageUrl: `  ${url} ` })));

    expect((await products.findById("product-new"))?.imageUrl?.value).toBe(url);
  });

  it("preço zero é aceito (brinde)", async () => {
    expectRight(await sut.execute(input({ priceCents: 0 })));
  });

  it("categoria inexistente → CategoryNotFoundError, sem gravar nada", async () => {
    const error = expectLeft(await sut.execute(input({ categoryId: "missing" })));

    expect(error).toBeInstanceOf(CategoryNotFoundError);
    expect(products.items).toHaveLength(1);
    expect(await stock.findByProduct("product-new")).toBeNull();
    expect(uow.rollbacks).toBe(1);
  });

  it("SKU em uso (qualquer caixa) → SkuAlreadyInUseError", async () => {
    const error = expectLeft(await sut.execute(input({ sku: "cam-001" })));

    expect(error).toBeInstanceOf(SkuAlreadyInUseError);
    expect(products.items).toHaveLength(1);
  });

  it.each([
    [{ sku: "x" }, "Sku"],
    [{ name: "  " }, "ProductName"],
    [{ priceCents: -1 }, "Money"],
    [{ priceCents: 10.5 }, "Money"],
    [{ imageUrl: "ftp://cdn.example.com/a.webp" }, "ImageUrl"],
    [{ imageUrl: "products/a.webp" }, "ImageUrl"],
  ])("entrada inválida %o → InvalidValueError(%s), sem abrir transação", async (override, field) => {
    const error = expectLeft(await sut.execute(input(override)));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field });
    expect(uow.commits + uow.rollbacks).toBe(0);
  });
});
