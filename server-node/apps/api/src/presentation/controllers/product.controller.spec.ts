import { beforeEach, describe, expect, it } from "vitest";
import { CreateProduct } from "@/application/use-cases/product/create-product.use-case";
import { LoadProductById } from "@/application/use-cases/product/load-product-by-id.use-case";
import { LoadProductBySku } from "@/application/use-cases/product/load-product-by-sku.use-case";
import { LoadProducts } from "@/application/use-cases/product/load-products.use-case";
import { UpdateProduct } from "@/application/use-cases/product/update-product.use-case";
import { makeCategory } from "@test/factories/make-category";
import { makeProduct } from "@test/factories/make-product";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryUnitOfWork } from "@test/fakes/in-memory-unit-of-work";
import { ReplySpy } from "@test/fakes/reply-spy";
import { productName, sku } from "@test/helpers/value-objects";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { makeStockItem } from "@test/factories/make-stock-item";
import { InMemoryStockRepository } from "@test/repositories/in-memory-stock.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { ProductController } from "./product.controller";

const CATEGORY = "00000000-0000-4000-8000-000000000001";
const PRODUCT = "00000000-0000-4000-8000-000000000011";
const NOW = new Date("2026-01-01T10:00:00Z");

describe("ProductController", () => {
  let spy: ReplySpy;
  let sut: ProductController;

  beforeEach(() => {
    const categories = new InMemoryCategoryRepository([makeCategory({}, CATEGORY)]);
    const products = new InMemoryProductRepository(
      [
        makeProduct({ categoryId: CATEGORY }, PRODUCT), // Camiseta Básica, CAM-001, 4990
        makeProduct(
          { categoryId: CATEGORY, name: productName("Antiga"), sku: sku("ANT-001"), active: false },
          "inativo",
        ),
      ],
      categories,
    );
    const stock = new InMemoryStockRepository([makeStockItem({}, PRODUCT)]);
    products.useStock(stock);
    const uow = new InMemoryUnitOfWork({ categories, products, stock });
    const clock = new FixedClock(NOW);
    spy = new ReplySpy();
    sut = new ProductController({
      create: new CreateProduct(uow, { generate: () => "product-new" }, clock),
      update: new UpdateProduct(products, categories, clock),
      list: new LoadProducts(products),
      findById: new LoadProductById(products, stock),
      findBySku: new LoadProductBySku(products, stock),
    });
  });

  it("list sem loadStock: inStock (público), sem as quantidades", async () => {
    const page = await sut.list({ pageSize: 10 });

    expect(page.items[0]).toMatchObject({ id: PRODUCT, inStock: true });
    expect(page.items[0]).not.toHaveProperty("stock");
  });

  it("list com loadStock: cada item traz stock e inStock", async () => {
    const page = await sut.list({ pageSize: 10, loadStock: true });

    expect(page).toMatchObject({ pageSize: 10, nextCursor: null });
    expect(page.items).toEqual([
      {
        id: PRODUCT,
        categoryId: CATEGORY,
        sku: "CAM-001",
        name: "Camiseta Básica",
        description: "Camiseta de algodão",
        priceCents: 4990,
        imageUrl: null,
        active: true,
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        stock: { onHand: 10, reserved: 0, available: 10 },
        inStock: true,
        category: { id: CATEGORY, name: "Camisetas", slug: "camisetas" },
      },
    ]);
  });

  it("list: search filtra pelo nome do produto ou da categoria", async () => {
    const names = async (search: string) =>
      (await sut.list({ pageSize: 10, search })).items.map((item) => item.name);

    expect(await names("básica")).toEqual(["Camiseta Básica"]);
    expect(await names("camisetas")).toEqual(["Camiseta Básica"]); // pela categoria
    expect(await names("calça")).toEqual([]);
  });

  it("findById de um inativo: inStock false", async () => {
    expect(await sut.findById({ id: "inativo" }, spy.reply)).toMatchObject({ active: false, inStock: false });
  });

  it("findBySku inexistente → 404", async () => {
    await sut.findBySku({ sku: "XYZ-999" }, spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "product_not_found" });
  });

  it("create: 201 com o produto; descrição ausente vira vazia", async () => {
    await sut.create({ categoryId: CATEGORY, sku: "cal-001", name: "Calça", priceCents: 9990 }, spy.reply);

    expect(spy.statusCode).toBe(201);
    expect(spy.body).toMatchObject({ id: "product-new", sku: "CAL-001", description: "", active: true });
  });

  it("create com imageUrl: o produto nasce com a imagem", async () => {
    const imageUrl = "http://localhost:4566/shop-products/products/img-1.webp";
    await sut.create({ categoryId: CATEGORY, sku: "cal-001", name: "Calça", priceCents: 9990, imageUrl }, spy.reply);

    expect(spy.statusCode).toBe(201);
    expect(spy.body).toMatchObject({ imageUrl });
  });

  it("create sem imageUrl: imageUrl null", async () => {
    await sut.create({ categoryId: CATEGORY, sku: "cal-001", name: "Calça", priceCents: 9990 }, spy.reply);

    expect(spy.body).toMatchObject({ imageUrl: null });
  });

  it("create com imageUrl inválida → 422 (ImageUrl)", async () => {
    await sut.create(
      { categoryId: CATEGORY, sku: "cal-001", name: "Calça", priceCents: 9990, imageUrl: "nao-e-url" },
      spy.reply,
    );

    expect(spy.statusCode).toBe(422);
    expect(spy.body).toMatchObject({ field: "ImageUrl" });
  });

  it("create com SKU em uso → 409", async () => {
    await sut.create({ categoryId: CATEGORY, sku: "CAM-001", name: "Outra", priceCents: 1 }, spy.reply);

    expect(spy.statusCode).toBe(409);
  });

  it("update: repassa só os campos enviados (a resposta do painel não tem inStock)", async () => {
    const body = await sut.update({ id: PRODUCT }, { active: false }, spy.reply);

    expect(body).toMatchObject({ name: "Camiseta Básica", priceCents: 4990, active: false });
    expect(body).not.toHaveProperty("inStock");
  });

  it("update: imageUrl grava a imagem; null remove", async () => {
    const url = "http://localhost:4566/shop-products/products/img-1.webp";

    expect(await sut.update({ id: PRODUCT }, { imageUrl: url }, spy.reply)).toMatchObject({ imageUrl: url });
    expect(await sut.update({ id: PRODUCT }, { imageUrl: null }, spy.reply)).toMatchObject({ imageUrl: null });
  });

  it("update com imageUrl que não é http(s) → 422 (ImageUrl)", async () => {
    await sut.update({ id: PRODUCT }, { imageUrl: "ftp://cdn.example.com/a.webp" }, spy.reply);

    expect(spy.statusCode).toBe(422);
    expect(spy.body).toMatchObject({ field: "ImageUrl" });
  });

  it("update com preço fracionado → 422 (Money)", async () => {
    await sut.update({ id: PRODUCT }, { priceCents: 10.5 }, spy.reply);

    expect(spy.statusCode).toBe(422);
    expect(spy.body).toMatchObject({ field: "Money" });
  });
});
