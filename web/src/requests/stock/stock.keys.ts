import type { StockMovementsParams } from "./stock.types";

/** Chaves de cache do estoque. Tudo começa em `["stock"]`. */
export const stockKeys = {
  all: ["stock"] as const,
  lists: () => [...stockKeys.all, "list"] as const,
  list: (productIds: string[]) => [...stockKeys.lists(), productIds] as const,
  details: () => [...stockKeys.all, "detail"] as const,
  detail: (productId: string) => [...stockKeys.details(), productId] as const,
  movementsOf: (productId: string) =>
    [...stockKeys.all, "movements", productId] as const,
  movements: (productId: string, params: StockMovementsParams) =>
    [...stockKeys.movementsOf(productId), params] as const,
};
