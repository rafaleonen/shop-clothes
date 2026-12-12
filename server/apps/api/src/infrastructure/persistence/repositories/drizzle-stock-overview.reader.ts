import { and, asc, eq, or, sql } from "drizzle-orm";
import { cursorPageOf, type CursorPage, type CursorPageRequest } from "@/core/pagination";
import type {
  StockOverviewCursor,
  StockOverviewFilter,
  StockOverviewItem,
  StockOverviewReader,
} from "@/application/ports/stock-overview-reader";
import type { DB } from "../client";
import { products, stock } from "../drizzle/schema";
import { matchesTsQuery, prefixTsQuery } from "../helpers/full-text-search";

export class DrizzleStockOverviewReader implements StockOverviewReader {
  constructor(private readonly db: DB) {}

  async find(
    { search }: StockOverviewFilter,
    { after, pageSize }: CursorPageRequest<StockOverviewCursor>,
  ): Promise<CursorPage<StockOverviewItem, StockOverviewCursor>> {
    // Sem produto (LEFT JOIN sem par), o nome vale '' na ordem e no cursor.
    const sortName = sql<string>`coalesce(${products.name}, '')`;
    const query = search === undefined ? null : prefixTsQuery(search);

    const rows = await this.db
      .select({
        productId: stock.productId,
        onHand: stock.onHand,
        reserved: stock.reserved,
        product: {
          id: products.id,
          sku: products.sku,
          name: products.name,
          priceCents: products.priceCents,
          imageUrl: products.imageUrl,
          active: products.active,
        },
      })
      .from(stock)
      .leftJoin(products, eq(products.id, stock.productId))
      .where(
        and(
          // Busca textual nos vetores do produto (GIN em cada um; o OR vira um BitmapOr).
          query === null
            ? undefined
            : or(
                matchesTsQuery(products.nameSearch, "portuguese", query),
                matchesTsQuery(products.skuSearch, "simple", query),
              ),
          // Keyset: logo depois do último item da página anterior, na mesma ordem do ORDER BY.
          after === undefined
            ? undefined
            : sql`(${sortName}, ${stock.productId}) > (${after.name}, ${after.id})`,
        ),
      )
      .orderBy(asc(sortName), asc(stock.productId)) // o id do produto desempata
      .limit(pageSize + 1); // o item a mais só diz se há próxima página

    const items = rows.map(
      (row): StockOverviewItem => ({
        productId: row.productId,
        onHand: row.onHand,
        reserved: row.reserved,
        available: row.onHand - row.reserved,
        product: row.product,
      }),
    );
    return cursorPageOf(items, pageSize, (item) => ({
      name: item.product?.name ?? "",
      id: item.productId,
    }));
  }
}
