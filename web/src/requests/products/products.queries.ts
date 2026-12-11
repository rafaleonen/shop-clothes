import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { getProductById, getProductBySku, listProducts } from "./products.api";
import { productsKeys } from "./products.keys";
import type { ProductsListParams } from "./products.types";

/** Catálogo paginado por cursor (`nextCursor: null` = última página). */
export function productsInfiniteQueryOptions(params: ProductsListParams = {}) {
  return infiniteQueryOptions({
    queryKey: productsKeys.list(params),
    queryFn: ({ pageParam, signal }) =>
      listProducts({ ...params, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function productQueryOptions(id: string) {
  return queryOptions({
    queryKey: productsKeys.detail(id),
    queryFn: ({ signal }) => getProductById(id, signal),
    enabled: id !== "",
  });
}

export function productBySkuQueryOptions(sku: string) {
  const normalized = sku.trim().toUpperCase();
  return queryOptions({
    queryKey: productsKeys.bySku(normalized),
    queryFn: ({ signal }) => getProductBySku(normalized, signal),
    enabled: normalized !== "",
  });
}
