import { describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { money, productName, sku } from "@test/helpers/value-objects";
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

    it("remove espaços nas pontas da descrição", () => {
      expect(Product.create("prod-1", props()).description).toBe(
        "Algodão 100%",
      );
    });
  });

  describe("deactivate / activate", () => {
    it("tira de venda e volta a vender", () => {
      const product = makeProduct();

      product.deactivate();
      expect(product.isActive).toBe(false);

      product.activate();
      expect(product.isActive).toBe(true);
    });

    it("é idempotente", () => {
      const product = makeProduct({ active: false });
      product.deactivate();
      expect(product.isActive).toBe(false);
    });
  });

  describe("changeCategory", () => {
    it("move o produto para outra categoria", () => {
      const product = makeProduct();
      product.changeCategory("category-2");
      expect(product.categoryId).toBe("category-2");
    });
  });

  describe("changePrice", () => {
    it("troca o preço", () => {
      const product = makeProduct();
      product.changePrice(money(5990));
      expect(product.price.cents).toBe(5990);
    });
  });
});
