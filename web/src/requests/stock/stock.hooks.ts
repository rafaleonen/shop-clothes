import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { productsKeys } from "../products";
import { restockStock, restockStockBatch, writeOffStock } from "./stock.api";
import { stockKeys } from "./stock.keys";
import {
  stockListQueryOptions,
  stockMovementsInfiniteQueryOptions,
  stockOverviewQueryOptions,
  stockQueryOptions,
} from "./stock.queries";
import type {
  StockLevel,
  StockMovementsParams,
  StockOverviewParams,
} from "./stock.types";

export function useStockList(productIds: string[]) {
  return useQuery(stockListQueryOptions(productIds));
}

/** Uma página do overview do painel, pelo `cursor` (ver `stockOverviewQueryOptions`). */
export function useStockOverview(params: StockOverviewParams = {}) {
  return useQuery(stockOverviewQueryOptions(params));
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

/** Entrada em lote: grava cada saldo devolvido e invalida o mesmo que os ajustes individuais. */
export function useRestockStockBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restockStockBatch,
    onSuccess: async (levels: StockLevel[]) => {
      for (const level of levels) {
        queryClient.setQueryData(stockKeys.detail(level.productId), level);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: stockKeys.lists() }),
        ...levels.map((level) =>
          queryClient.invalidateQueries({ queryKey: stockKeys.movementsOf(level.productId) }),
        ),
        queryClient.invalidateQueries({ queryKey: productsKeys.all }),
      ]);
    },
  });
}
