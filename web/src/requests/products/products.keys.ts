import type { ProductsListParams, ProductsPageParams } from "./products.types";

/** Chaves de cache dos produtos. Tudo começa em `["products"]`. */
export const productsKeys = {
  all: ["products"] as const,
  lists: () => [...productsKeys.all, "list"] as const,
  list: (params: ProductsListParams) =>
    [...productsKeys.lists(), params] as const,
  /** Uma página avulsa (anterior/próxima); fica sob `lists()` para invalidar junto. */
  page: (params: ProductsPageParams) =>
    [...productsKeys.lists(), "page", params] as const,
  details: () => [...productsKeys.all, "detail"] as const,
  detail: (id: string) => [...productsKeys.details(), id] as const,
  skus: () => [...productsKeys.all, "sku"] as const,
  bySku: (sku: string) => [...productsKeys.skus(), sku] as const,
};
