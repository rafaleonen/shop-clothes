import {
  DEFAULT_PAGE_SIZE,
  type CursorPage,
} from "@/core/pagination";
import type {
  ProductCursor,
  ProductRepository,
} from "@/domain/repositories/product.repository";
import type { StockRepository } from "@/domain/repositories/stock.repository";
import {
  withAvailability,
  type ProductWithAvailability,
} from "./product-availability";

export interface LoadProductsInput {
  categoryId?: string;
  /** Padrão: true (catálogo da loja: só o que está à venda). */
  onlyActive?: boolean;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: ProductCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/** Uma página de produtos, ordenados por nome, com a disponibilidade (uma consulta ao estoque por página). */
export class LoadProducts {
  constructor(
    private readonly products: ProductRepository,
    private readonly stock: StockRepository,
  ) {}

  async execute({
    categoryId,
    onlyActive = true,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadProductsInput = {}): Promise<CursorPage<ProductWithAvailability, ProductCursor>> {
    const page = await this.products.find(
      { onlyActive, ...(categoryId !== undefined && { categoryId }) },
      { pageSize, ...(cursor !== undefined && { after: cursor }) },
    );

    return {
      items: await withAvailability(this.stock, page.items),
      nextCursor: page.nextCursor,
    };
  }
}
