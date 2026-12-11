import { apiRequest } from "../../shared/api";
import type {
  AdjustStockInput,
  RestockBatchInput,
  StockLevel,
  StockOverviewPage,
  StockOverviewParams,
  StockMovementsPage,
  StockMovementsParams,
} from "./stock.types";

// Tudo com token `admin`. Produto sem linha de estoque responde 404 `stock_not_found`.

/** Saldos de vários produtos (até 100), na ordem pedida. */
export function listStock(productIds: string[], signal?: AbortSignal) {
  return apiRequest<StockLevel[]>("/stock", {
    query: { productIds: productIds.join(",") },
    audience: "admin",
    signal,
  });
}

/** Todos os saldos com o produto, por nome; busca por nome ou SKU, paginado por cursor. */
export function listStockOverview(params: StockOverviewParams, signal?: AbortSignal) {
  return apiRequest<StockOverviewPage>("/stock/overview", {
    query: params,
    audience: "admin",
    signal,
  });
}

export function getStock(productId: string, signal?: AbortSignal) {
  return apiRequest<StockLevel>(`/stock/${encodeURIComponent(productId)}`, {
    audience: "admin",
    signal,
  });
}

/** Extrato do mais recente para o mais antigo, paginado por cursor. */
export function listStockMovements(
  productId: string,
  params: StockMovementsParams & { cursor?: string },
  signal?: AbortSignal,
) {
  return apiRequest<StockMovementsPage>(
    `/stock/${encodeURIComponent(productId)}/movements`,
    { query: params, audience: "admin", signal },
  );
}

type AdjustStockRequest = { productId: string } & AdjustStockInput;

function adjustStock(
  action: "restock" | "write-off",
  { productId, quantity }: AdjustStockRequest,
) {
  return apiRequest<StockLevel>(
    `/stock/${encodeURIComponent(productId)}/${action}`,
    { method: "POST", body: { quantity }, audience: "admin" },
  );
}

/** Entrada: soma ao físico. Recurso ocupado responde 503 (pode repetir). */
export function restockStock(input: AdjustStockRequest) {
  return adjustStock("restock", input);
}

/** Baixa: tira do disponível, nunca do reservado (mais do que o disponível dá 409). */
export function writeOffStock(input: AdjustStockRequest) {
  return adjustStock("write-off", input);
}

/**
 * Entrada em lote, tudo ou nada: devolve os saldos na ordem pedida. Produto sem estoque
 * dá 404 e quantidade inválida, 422 (nada é gravado); recurso ocupado, 503.
 */
export function restockStockBatch(input: RestockBatchInput) {
  return apiRequest<StockLevel[]>("/stock/restock/batch", {
    method: "POST",
    body: input,
    audience: "admin",
  });
}
