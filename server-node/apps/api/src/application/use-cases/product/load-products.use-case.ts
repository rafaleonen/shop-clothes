import {
  DEFAULT_PAGE_SIZE,
  type CursorPage,
} from "@/core/pagination";
import type { Product } from "@/domain/entities/product.entity";
import type {
  ProductCursor,
  ProductRepository,
} from "@/domain/repositories/product.repository";

export interface LoadProductsInput {
  categoryId?: string;
  /** Padrão: true (catálogo da loja: só o que está à venda). */
  onlyActive?: boolean;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: ProductCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/** Uma página de produtos, ordenados por nome. */
export class LoadProducts {
  constructor(private readonly products: ProductRepository) {}

  async execute({
    categoryId,
    onlyActive = true,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadProductsInput = {}): Promise<CursorPage<Product, ProductCursor>> {
    return this.products.find(
      { onlyActive, ...(categoryId !== undefined && { categoryId }) },
      { pageSize, ...(cursor !== undefined && { after: cursor }) },
    );
  }
}
