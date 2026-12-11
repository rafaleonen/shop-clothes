import { DEFAULT_PAGE_SIZE, type CursorPage } from "@/core/pagination";
import type {
  StockOverviewCursor,
  StockOverviewItem,
  StockOverviewReader,
} from "@/application/ports/stock-overview-reader";

export interface LoadStockInput {
  /** Parte do nome ou do SKU do produto; ausente ou vazio = todos. */
  search?: string;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: StockOverviewCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/**
 * A listagem do estoque do painel: todos os saldos, cada um com o seu produto, ordenados pelo
 * nome do produto e filtrados (opcionalmente) por nome ou SKU.
 */
export class LoadStock {
  constructor(private readonly reader: StockOverviewReader) {}

  execute({
    search,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadStockInput = {}): Promise<CursorPage<StockOverviewItem, StockOverviewCursor>> {
    const term = search?.trim();

    return this.reader.find(
      { ...(term && { search: term }) },
      { pageSize, ...(cursor !== undefined && { after: cursor }) },
    );
  }
}
