import { describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { money, productName, sku } from "@test/helpers/value-objects";
import { Product, type CreateProductProps } from "./product.entity";

const NOW = new Date("2026-01-01T10:00:00Z");

const props = (): CreateProductProps => ({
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
    });

    it("remove espaços nas pontas da descrição", () => {
      expect(Product.create("prod-1", props()).description).toBe(
        "Algodão 100%",
      );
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
