import { describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { imageUrl, money, productName, sku } from "@test/helpers/value-objects";
import { Product, type CreateProductProps } from "./product.entity";

const NOW = new Date("2026-01-01T10:00:00Z");

const props = (): CreateProductProps => ({
  categoryId: "category-1",
  sku: sku("CAM-001"),
  name: productName("Camiseta Básica"),
  description: "  Algodão 100%  ",
  price: money(4990),
  now: NOW,
});

describe("Product", () => {
  describe("create", () => {
    it("cria o produto com os value objects recebidos", () => {
      const p = props();
      const product = Product.create("prod-1", p);

      expect(product.id).toBe("prod-1");
      expect(product.sku).toBe(p.sku);
      expect(product.name).toBe(p.name);
      expect(product.price).toBe(p.price);
      expect(product.categoryId).toBe("category-1");
    });

    it("nasce ativo", () => {
      expect(Product.create("prod-1", props()).isActive).toBe(true);
    });

    it("nasce sem imagem quando ela não vem", () => {
      expect(Product.create("prod-1", props()).imageUrl).toBeNull();
    });

    it("guarda a imagem recebida", () => {
      const url = imageUrl("https://cdn.example.com/products/img-1.webp");
      expect(Product.create("prod-1", { ...props(), imageUrl: url }).imageUrl).toBe(url);
    });

    it("remove espaços nas pontas da descrição", () => {
      expect(Product.create("prod-1", props()).description).toBe(
        "Algodão 100%",
      );
    });
  });

  // makeProduct nasce com createdAt/updatedAt = NOW; LATER marca a alteração.
  const LATER = new Date("2026-01-02T15:30:00Z");

  describe("deactivate / activate", () => {
    it("tira de venda e volta a vender, atualizando o updatedAt", () => {
      const product = makeProduct();

      product.deactivate(LATER);
      expect(product.isActive).toBe(false);
      expect(product.updatedAt).toEqual(LATER);

      const evenLater = new Date("2026-01-03T09:00:00Z");
      product.activate(evenLater);
      expect(product.isActive).toBe(true);
      expect(product.updatedAt).toEqual(evenLater);
    });

    it.each([
      [
        "deactivate num produto inativo",
        false,
        (p: Product) => p.deactivate(LATER),
      ],
      ["activate num produto ativo", true, (p: Product) => p.activate(LATER)],
    ])("é idempotente: %s não muda nada, nem o updatedAt", (_, active, act) => {
      const product = makeProduct({ active });
      act(product);
      expect(product.isActive).toBe(active);
      expect(product.updatedAt).toEqual(NOW);
    });
  });

  describe("changeCategory", () => {
    it("move o produto para outra categoria e atualiza o updatedAt", () => {
      const product = makeProduct();
      product.changeCategory("category-2", LATER);
      expect(product.categoryId).toBe("category-2");
      expect(product.updatedAt).toEqual(LATER);
    });
  });

  describe("changePrice", () => {
    it("troca o preço e atualiza o updatedAt", () => {
      const product = makeProduct();
      product.changePrice(money(5990), LATER);
      expect(product.price.cents).toBe(5990);
      expect(product.updatedAt).toEqual(LATER);
    });
  });

  describe("changeDescription", () => {
    it("troca a descrição e atualiza o updatedAt", () => {
      const product = makeProduct();
      product.changeDescription("Malha fria", LATER);
      expect(product.description).toBe("Malha fria");
      expect(product.updatedAt).toEqual(LATER);
    });
  });

  describe("rename", () => {
    it("troca o nome e atualiza o updatedAt", () => {
      const product = makeProduct();
      product.rename(productName("Camiseta Premium"), LATER);
      expect(product.name.value).toBe("Camiseta Premium");
      expect(product.updatedAt).toEqual(LATER);
    });
  });

  describe("changeImage", () => {
    const IMG_1 = "https://cdn.example.com/products/img-1.webp";
    const IMG_2 = "https://cdn.example.com/products/img-2.webp";

    it.each([
      ["coloca a imagem num produto sem imagem", null, IMG_1],
      ["troca a imagem", IMG_1, IMG_2],
      ["remove a imagem (null)", IMG_1, null],
    ])("%s e atualiza o updatedAt", (_, before, after) => {
      const product = makeProduct({ imageUrl: before === null ? null : imageUrl(before) });
      product.changeImage(after === null ? null : imageUrl(after), LATER);
      expect(product.imageUrl?.value ?? null).toBe(after);
      expect(product.updatedAt).toEqual(LATER);
    });

    it.each([
      ["a mesma URL", IMG_1],
      ["null num produto sem imagem", null],
    ])("é idempotente: %s não muda nada, nem o updatedAt", (_, url) => {
      const product = makeProduct({ imageUrl: url === null ? null : imageUrl(url) });
      product.changeImage(url === null ? null : imageUrl(url), LATER);
      expect(product.imageUrl?.value ?? null).toBe(url);
      expect(product.updatedAt).toEqual(NOW);
    });
  });

  it("nenhuma alteração mexe no createdAt", () => {
    const product = makeProduct();
    product.changePrice(money(5990), LATER);
    expect(product.createdAt).toEqual(NOW);
  });
});
