import { useQuery } from "@tanstack/react-query";
import { productsPageQueryOptions, type ProductListItem } from "../requests/products";
import type { RestockBatchInput } from "../requests/stock";
import { isApiError } from "../shared/api";
import { useDebouncedValue } from "../shared/hooks";
import { movementReasons } from "./admin-stock-adjust.logic";

export { STOCK_PATH } from "./admin-stock-adjust.logic";

/** Resultados da busca de "Adicionar produto". */
export const SEARCH_RESULTS = 6;
export const SEARCH_DELAY_MS = 300;

/** Motivo, nota fiscal e data ficam só na tela: o lote da API recebe apenas os itens. */
export const entryReasons = movementReasons.entrada;

/** Uma linha do lote: o produto da busca (com `stock`) e a quantidade a somar. */
export type BatchLine = { product: ProductListItem; quantity: number };

/** Itens do lote para a API: só as linhas com quantidade maior que zero. */
export function batchItems(lines: BatchLine[]): RestockBatchInput["items"] {
  return lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ productId: line.product.id, quantity: line.quantity }));
}

/**
 * Busca de produtos com o saldo (`loadStock`), `SEARCH_DELAY_MS` depois da última tecla.
 * Campo vazio não busca. `term`: o texto já aplicado (aparado).
 */
export function useProductSearch(query: string) {
  const term = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const results = useQuery({
    ...productsPageQueryOptions({ search: term, loadStock: "true", pageSize: SEARCH_RESULTS }),
    enabled: term !== "",
  });
  return { term, results };
}

export function batchErrorMessage(error: unknown) {
  if (isApiError(error)) {
    if (error.status === 404) {
      return "Algum produto do lote não tem registro de estoque. Nada foi gravado.";
    }
    if (error.status === 422) return "Alguma quantidade é inválida. Nada foi gravado.";
    if (error.status === 503) return "O estoque está ocupado agora. Tente de novo em instantes.";
  }
  return "Não foi possível registrar a entrada. Tente de novo.";
}
