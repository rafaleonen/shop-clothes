import { paginateAfter, type CursorPage, type CursorPageRequest } from "@/core/pagination";
import type {
  StockOverviewCursor,
  StockOverviewFilter,
  StockOverviewItem,
  StockOverviewReader,
} from "@/application/ports/stock-overview-reader";
import type { InMemoryProductRepository } from "./in-memory-product.repository";
import type { InMemoryStockRepository } from "./in-memory-stock.repository";
import { isSearchable, matchesSearch } from "./search";

/**
 * Junta os saldos do `InMemoryStockRepository` com os produtos do `InMemoryProductRepository`,
 * como o `stock LEFT JOIN products` do Postgres: busca textual por nome ou SKU (`matchesSearch`,
 * prefixos, sem radical), ordem `nome do produto ('' sem produto), productId`.
 */
export class InMemoryStockOverviewReader implements StockOverviewReader {
  constructor(
    private readonly stock: InMemoryStockRepository,
    private readonly products: InMemoryProductRepository,
  ) {}

  find(
    { search }: StockOverviewFilter,
    page: CursorPageRequest<StockOverviewCursor>,
  ): Promise<CursorPage<StockOverviewItem, StockOverviewCursor>> {
    const productsById = new Map(this.products.items.map((p) => [p.id, p]));

    const sorted = this.stock.items
      .map((item): StockOverviewItem => {
        const product = productsById.get(item.productId);
        return {
          productId: item.productId,
          onHand: item.onHand.value,
          reserved: item.reserved.value,
          available: item.available.value,
          product: product
            ? {
                id: product.id,
                sku: product.sku.value,
                name: product.name.value,
                priceCents: product.price.cents,
                imageUrl: product.imageUrl?.value ?? null,
                active: product.isActive,
              }
            : null,
        };
      })
      .filter(
        ({ product }) =>
          !isSearchable(search) ||
          (product !== null &&
            (matchesSearch(search, product.name) || matchesSearch(search, product.sku))),
      )
      .sort((a, b) => compare(keyOf(a), keyOf(b)));

    return Promise.resolve(paginateAfter(sorted, page, keyOf, compare));
  }
}

const keyOf = (item: StockOverviewItem): StockOverviewCursor => ({
  name: item.product?.name ?? "",
  id: item.productId,
});

const compare = (a: StockOverviewCursor, b: StockOverviewCursor) =>
  a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
