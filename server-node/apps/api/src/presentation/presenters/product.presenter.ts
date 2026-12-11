import type { Product } from "@/domain/entities/product.entity";
import type { ProductListEntry } from "@/application/use-cases/product/load-products.use-case";
import type { ProductWithAvailability } from "@/application/use-cases/product/product-availability";
import type {
  CatalogProductListItemResponse,
  CatalogProductResponse,
  ProductResponse,
} from "@/presentation/schemas/product.schemas";

/** Entidade → JSON da API. Dinheiro sai em centavos (`priceCents`): quem formata é o web. */
export const ProductPresenter = {
  toHttp(product: Product): ProductResponse {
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

  /** Catálogo público: o produto mais `inStock`. */
  toCatalogHttp({ product, inStock }: ProductWithAvailability): CatalogProductResponse {
    return { ...ProductPresenter.toHttp(product), inStock };
  },

  /** Item da listagem: o produto com `inStock`, a categoria (ou `null`) e o `stock`, se veio. */
  toCatalogListHttp(entry: ProductListEntry): CatalogProductListItemResponse {
    const { product, category, inStock } = entry;
    return {
      ...ProductPresenter.toCatalogHttp({ product, inStock }),
      ...("stock" in entry && { stock: entry.stock === null ? null : { ...entry.stock } }),
      category: category === null ? null : { ...category },
    };
  },
};
