import type { CursorPage, CursorPageRequest } from "@/core/pagination";
import type { StockMovement } from "@/domain/entities/stock-item.entity";

/** Um movimento já gravado: o `id` é o da tabela (bigint identity), que desempata o cursor. */
export interface RecordedStockMovement extends StockMovement {
  readonly id: number;
}

/** Chave dos movimentos, do mais recente para o mais antigo (`occurred_at DESC, id DESC`). */
export interface StockMovementCursor {
  readonly occurredAt: Date;
  readonly id: number;
}

/**
 * Leitura do histórico de movimentos (o "extrato" do estoque). Não é repositório do agregado:
 * o `StockItem` só acumula os movimentos novos para gravar e nunca os carrega de volta. É uma
 * consulta para o painel, por isso fica em `application/ports`, como as outras projeções.
 */
export interface StockMovementReader {
  findByProduct(
    productId: string,
    page: CursorPageRequest<StockMovementCursor>,
  ): Promise<CursorPage<RecordedStockMovement, StockMovementCursor>>;
}
