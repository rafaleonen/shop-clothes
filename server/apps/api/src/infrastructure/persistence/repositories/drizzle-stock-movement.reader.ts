import { and, desc, eq, sql } from "drizzle-orm";
import { cursorPageOf, type CursorPage, type CursorPageRequest } from "@/core/pagination";
import type {
  RecordedStockMovement,
  StockMovementCursor,
  StockMovementReader,
} from "@/application/ports/stock-movement-reader";
import type { DB } from "../client";
import { StockMapper } from "../mappers/stock.mapper";
import { stockMovements } from "../drizzle/schema";

export class DrizzleStockMovementReader implements StockMovementReader {
  constructor(private readonly db: DB) {}

  async findByProduct(
    productId: string,
    { after, pageSize }: CursorPageRequest<StockMovementCursor>,
  ): Promise<CursorPage<RecordedStockMovement, StockMovementCursor>> {
    const rows = await this.db
      .select()
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.productId, productId),
          // Keyset decrescente: os movimentos anteriores ao último da página anterior.
          after === undefined
            ? undefined
            : sql`(${stockMovements.occurredAt}, ${stockMovements.id}) < (${after.occurredAt.toISOString()}, ${after.id})`,
        ),
      )
      // O índice (product_id, occurred_at) atende o filtro e a ordem (lido de trás para frente).
      .orderBy(desc(stockMovements.occurredAt), desc(stockMovements.id))
      .limit(pageSize + 1); // o item a mais só diz se há próxima página

    const movements = rows.map((row) => StockMapper.movementToRecord(row));
    return cursorPageOf(movements, pageSize, ({ occurredAt, id }) => ({ occurredAt, id }));
  }
}
