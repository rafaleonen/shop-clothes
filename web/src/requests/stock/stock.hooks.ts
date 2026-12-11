import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { productsKeys } from "../products";
import { restockStock, writeOffStock } from "./stock.api";
import { stockKeys } from "./stock.keys";
import {
  stockListQueryOptions,
  stockMovementsInfiniteQueryOptions,
  stockQueryOptions,
} from "./stock.queries";
import type { StockLevel, StockMovementsParams } from "./stock.types";

export function useStockList(productIds: string[]) {
  return useQuery(stockListQueryOptions(productIds));
}

export function useStock(productId: string) {
  return useQuery(stockQueryOptions(productId));
}

export function useStockMovements(
  productId: string,
  params: StockMovementsParams = {},
) {
  return useInfiniteQuery(stockMovementsInfiniteQueryOptions(productId, params));
}

/**
 * Ajuste devolve o saldo novo: grava o detalhe e invalida o que mudou junto
 * (listas de saldos, extrato do produto e o `inStock` do catálogo).
 */
function useAdjustStock(
  mutationFn: typeof restockStock | typeof writeOffStock,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async (level: StockLevel) => {
      queryClient.setQueryData(stockKeys.detail(level.productId), level);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: stockKeys.lists() }),
        queryClient.invalidateQueries({
          queryKey: stockKeys.movementsOf(level.productId),
        }),
        queryClient.invalidateQueries({ queryKey: productsKeys.all }),
      ]);
    },
  });
}

export function useRestockStock() {
  return useAdjustStock(restockStock);
}

export function useWriteOffStock() {
  return useAdjustStock(writeOffStock);
}
