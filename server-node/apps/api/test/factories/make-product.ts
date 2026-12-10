import { Product, type ProductProps } from "@/domain/entities/product.entity";
import { money, productName, sku } from "@test/helpers/value-objects";

/**
 * Produto já existente (via restore: sem eventos). Sobrescreva só o que o teste precisa.
 * Para testar a criação em si, use Product.create direto.
 */
export function makeProduct(
  override: Partial<ProductProps> = {},
  id = "product-1",
): Product {
  const now = new Date("2026-01-01T10:00:00Z");
  return Product.restore(id, {
    categoryId: "category-1",
    sku: sku("CAM-001"),
    name: productName("Camiseta Básica"),
    description: "Camiseta de algodão",
    price: money(4990),
    imageUrl: null,
    active: true,
    createdAt: now,
    updatedAt: now,
    ...override,
  });
}
