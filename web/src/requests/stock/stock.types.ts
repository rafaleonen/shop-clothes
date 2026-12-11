import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

/** Saldo de um produto: físico (`onHand`), reservado e disponível. */
export type StockLevel = ApiResponse<"/stock/{productId}", "get">;

export type StockMovementsPage = ApiResponse<
  "/stock/{productId}/movements",
  "get"
>;
/** `RESERVE`, `RELEASE` e `COMMIT` vêm de pedidos; `ADJUST`, do painel. */
export type StockMovement = StockMovementsPage["items"][number];
export type StockMovementsParams = Omit<
  ApiQuery<"/stock/{productId}/movements", "get">,
  "cursor"
>;

/** `quantity`: unidades, inteiro maior que zero. */
export type AdjustStockInput = ApiBody<"/stock/{productId}/restock", "post">;

/** Uma página de `GET /stock/overview`: saldos com o produto, por nome. */
export type StockOverviewPage = ApiResponse<"/stock/overview", "get">;
/** `product: null` só se o produto sumiu (a FK impede; o LEFT JOIN não promete). */
export type StockOverviewItem = StockOverviewPage["items"][number];
/** `search`: parte do nome ou do SKU. Sem `cursor`: primeira página. */
export type StockOverviewParams = ApiQuery<"/stock/overview", "get">;

/** Entrada em lote: um item por produto (`quantity` > 0), até 100. Tudo ou nada. */
export type RestockBatchInput = ApiBody<"/stock/restock/batch", "post">;
