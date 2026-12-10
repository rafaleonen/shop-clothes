import { paginateAfter, type CursorPage, type CursorPageRequest } from "@/core/pagination";
import type {
  RecordedStockMovement,
  StockMovementCursor,
  StockMovementReader,
} from "@/application/ports/stock-movement-reader";
import type { InMemoryStockRepository } from "./in-memory-stock.repository";

/**
 * Lê os movimentos gravados pelo `InMemoryStockRepository`, como a consulta no Postgres:
 * `id` = posição de gravação + 1 (a identity), ordem `occurredAt DESC, id DESC`.
 */
export class InMemoryStockMovementReader implements StockMovementReader {
  constructor(private readonly stock: InMemoryStockRepository) {}

  findByProduct(
    productId: string,
    page: CursorPageRequest<StockMovementCursor>,
  ): Promise<CursorPage<RecordedStockMovement, StockMovementCursor>> {
    const sorted = this.stock.movements
      .map((movement, index): RecordedStockMovement => ({ ...movement, id: index + 1 }))
      .filter((movement) => movement.productId === productId)
      .sort((a, b) => compare(keyOf(a), keyOf(b)));

    return Promise.resolve(paginateAfter(sorted, page, keyOf, compare));
  }
}

const keyOf = ({ occurredAt, id }: RecordedStockMovement): StockMovementCursor => ({ occurredAt, id });

/** Decrescente: o mais recente primeiro. */
const compare = (a: StockMovementCursor, b: StockMovementCursor) =>
  b.occurredAt.getTime() - a.occurredAt.getTime() || b.id - a.id;
