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
