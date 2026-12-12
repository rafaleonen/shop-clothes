import { Product, type ProductProps } from "@/domain/entities/product.entity";
import { ImageUrl } from "@/domain/value-objects/image-url.vo";
import { Money } from "@/domain/value-objects/money.vo";
import { ProductName } from "@/domain/value-objects/product-name.vo";
import { Sku } from "@/domain/value-objects/sku.vo";
import type { products } from "../drizzle/schema";

/** Sem os vetores de busca (`productColumns`): o mapper não precisa deles. */
type ProductRow = Omit<typeof products.$inferSelect, "nameSearch" | "skuSearch">;
type NewProductRow = typeof products.$inferInsert;

export const ProductMapper = {
  toDomain(row: ProductRow): Product {
    const props: ProductProps = {
      categoryId: row.categoryId,
      sku: Sku.restore(row.sku),
      name: ProductName.restore(row.name),
      description: row.description,
      price: Money.restore(row.priceCents), // bigint em mode "number": centavos cabem com folga
      imageUrl: row.imageUrl === null ? null : ImageUrl.restore(row.imageUrl),
      active: row.active,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };

    return Product.restore(row.id, props);
  },

  toPersistence(product: Product): NewProductRow {
    return {
      id: product.id,
      categoryId: product.categoryId,
      sku: product.sku.value,
      name: product.name.value,
      description: product.description,
      priceCents: product.price.cents,
      imageUrl: product.imageUrl?.value ?? null,
      active: product.isActive,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  },
};
