import { left, right, type Either } from "@/core/either";
import { DEFAULT_PAGE_SIZE, type CursorPage } from "@/core/pagination";
import type {
  RecordedStockMovement,
  StockMovementCursor,
  StockMovementReader,
} from "@/application/ports/stock-movement-reader";
import { StockItemNotFoundError } from "@/domain/errors/stock.errors";
import type { StockRepository } from "@/domain/repositories/stock.repository";

export interface LoadStockMovementsInput {
  productId: string;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: StockMovementCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/**
 * O extrato de um saldo: reservas, liberações, confirmações e ajustes, do mais recente para o
 * mais antigo. Produto sem linha em `stock` → `StockItemNotFoundError` (e não uma lista vazia).
 */
export class LoadStockMovements {
  constructor(
    private readonly stock: StockRepository,
    private readonly movements: StockMovementReader,
  ) {}

  async execute({
    productId,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadStockMovementsInput): Promise<
    Either<StockItemNotFoundError, CursorPage<RecordedStockMovement, StockMovementCursor>>
  > {
    if (!(await this.stock.findByProduct(productId))) {
      return left(new StockItemNotFoundError(productId));
    }

    return right(
      await this.movements.findByProduct(productId, {
        pageSize,
        ...(cursor !== undefined && { after: cursor }),
      }),
    );
  }
}
