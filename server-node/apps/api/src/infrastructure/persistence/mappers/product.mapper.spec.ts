import { describe, expect, it } from "vitest";
import { makeProduct } from "@test/factories/make-product";
import { imageUrl, money, productName, sku } from "@test/helpers/value-objects";
import { ProductMapper } from "./product.mapper";

const row = {
  id: "product-1",
  categoryId: "category-1",
  sku: "CAM-001",
  name: "Camiseta Básica",
  description: "Camiseta de algodão",
  priceCents: 4990,
  imageUrl: null,
  active: true,
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-02T10:00:00.000Z",
};

describe("ProductMapper", () => {
  describe("toDomain", () => {
    it("monta o produto a partir da linha", () => {
      const product = ProductMapper.toDomain(row);

      expect(product.id).toBe("product-1");
      expect(product.categoryId).toBe("category-1");
      expect(product.sku.value).toBe("CAM-001");
      expect(product.name.value).toBe("Camiseta Básica");
      expect(product.description).toBe("Camiseta de algodão");
      expect(product.price.cents).toBe(4990);
      expect(product.isActive).toBe(true);
      expect(product.createdAt).toEqual(new Date("2026-01-01T10:00:00Z"));
      expect(product.updatedAt).toEqual(new Date("2026-01-02T10:00:00Z"));
    });

    it("mapeia produto inativo", () => {
      expect(ProductMapper.toDomain({ ...row, active: false }).isActive).toBe(
        false,
      );
    });

    it("mapeia a imagem (null = sem imagem)", () => {
      expect(ProductMapper.toDomain(row).imageUrl).toBeNull();

      const url = "http://localhost:4566/shop-products/products/img-1.webp";
      expect(ProductMapper.toDomain({ ...row, imageUrl: url }).imageUrl?.value).toBe(url);
    });

    it("lê timestamptz no formato do Postgres (com fuso)", () => {
      const product = ProductMapper.toDomain({
        ...row,
        createdAt: "2026-01-01 07:00:00.123-03",
      });

      expect(product.createdAt).toEqual(new Date("2026-01-01T10:00:00.123Z"));
    });

    it("não emite eventos (restore)", () => {
      expect(ProductMapper.toDomain(row).pullEvents()).toEqual([]);
    });
  });

  describe("toPersistence", () => {
    it("converte o produto na linha, com datas em ISO", () => {
      const product = makeProduct(
        {
          categoryId: "category-2",
          sku: sku("CAL-002"),
          name: productName("Calça Jeans"),
          description: "",
          price: money(15990),
          imageUrl: imageUrl("https://cdn.example.com/products/img-2.webp"),
          active: false,
          createdAt: new Date("2026-01-01T10:00:00Z"),
          updatedAt: new Date("2026-01-03T12:30:00Z"),
        },
        "product-2",
      );

      expect(ProductMapper.toPersistence(product)).toEqual({
        id: "product-2",
        categoryId: "category-2",
        sku: "CAL-002",
        name: "Calça Jeans",
        description: "",
        priceCents: 15990,
        imageUrl: "https://cdn.example.com/products/img-2.webp",
        active: false,
        createdAt: "2026-01-01T10:00:00.000Z",
        updatedAt: "2026-01-03T12:30:00.000Z",
      });
    });
  });

  it("ida e volta preserva a linha", () => {
    expect(ProductMapper.toPersistence(ProductMapper.toDomain(row))).toEqual(
      row,
    );
  });
});
