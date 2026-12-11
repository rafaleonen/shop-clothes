import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { getStock, listStock, listStockMovements } from "./stock.api";
import { stockKeys } from "./stock.keys";
import type { StockMovementsParams } from "./stock.types";

/** Só busca com ao menos um id. */
export function stockListQueryOptions(productIds: string[]) {
  return queryOptions({
    queryKey: stockKeys.list(productIds),
    queryFn: ({ signal }) => listStock(productIds, signal),
    enabled: productIds.length > 0,
  });
}

export function stockQueryOptions(productId: string) {
  return queryOptions({
    queryKey: stockKeys.detail(productId),
    queryFn: ({ signal }) => getStock(productId, signal),
    enabled: productId !== "",
  });
}

export function stockMovementsInfiniteQueryOptions(
  productId: string,
  params: StockMovementsParams = {},
) {
  return infiniteQueryOptions({
    queryKey: stockKeys.movements(productId, params),
    queryFn: ({ pageParam, signal }) =>
      listStockMovements(productId, { ...params, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: productId !== "",
  });
}
