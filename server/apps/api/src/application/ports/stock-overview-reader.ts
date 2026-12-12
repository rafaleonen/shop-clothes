import type { CursorPage, CursorPageRequest } from "@/core/pagination";

/** Os dados do produto que a linha do estoque mostra no painel. */
export interface StockOverviewProduct {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly priceCents: number;
  /** `null` = produto sem imagem. */
  readonly imageUrl: string | null;
  readonly active: boolean;
}

/** Um saldo com o produto ao lado (`stock LEFT JOIN products`). */
export interface StockOverviewItem {
  readonly productId: string;
  readonly onHand: number;
  readonly reserved: number;
  /** onHand − reserved. */
  readonly available: number;
  /** `null` se o produto não for encontrado (a FK impede, mas o LEFT JOIN não promete). */
  readonly product: StockOverviewProduct | null;
}

export interface StockOverviewFilter {
  /**
   * Busca textual no nome ou no SKU do produto: cada palavra é o começo de uma palavra do campo
   * ("cami bran" encontra "Camiseta Branca"). Ausente ou sem letras/dígitos = todos.
   */
  readonly search?: string;
}

/**
 * Chave da listagem, ordenada pelo nome do produto (`''` sem produto) e desempatada pelo id
 * do produto (`id`).
 */
export interface StockOverviewCursor {
  readonly name: string;
  readonly id: string;
}

/**
 * Listagem do estoque para o painel: cada saldo com os dados do produto. Não é repositório do
 * agregado (junta duas tabelas e não devolve entidades): é uma consulta de leitura, como o
 * `StockMovementReader`. Sem lock: foto do momento.
 */
export interface StockOverviewReader {
  find(
    filter: StockOverviewFilter,
    page: CursorPageRequest<StockOverviewCursor>,
  ): Promise<CursorPage<StockOverviewItem, StockOverviewCursor>>;
}
