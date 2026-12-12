import {
  DEFAULT_PAGE_SIZE,
  type CursorPage,
} from "@/core/pagination";
import type {
  ProductCursor,
  ProductListEntry,
  ProductListItem,
  ProductListItemWithStock,
  ProductRepository,
} from "@/domain/repositories/product.repository";

export type { ProductListEntry, ProductListItem, ProductListItemWithStock };

export interface LoadProductsInput {
  categoryId?: string;
  /** Padrão: true (catálogo da loja: só o que está à venda). */
  onlyActive?: boolean;
  /** Busca textual no nome do produto ou da categoria; ausente ou vazio = todos. */
  search?: string;
  /**
   * true: cada item traz também `stock` (físico, reservado, disponível; `null` sem linha).
   * Padrão: false, só o `inStock`, que vem sempre. Quem pode pedir é decisão da rota (painel).
   */
  loadStock?: boolean;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: ProductCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/**
 * Uma página de produtos, ordenados por nome, cada um com a categoria, a disponibilidade
 * (`inStock`) e, se pedido, as quantidades do saldo (`stock`). Tudo numa consulta só. O tipo do item segue o `loadStock` (ver `ProductRepository.find`).
 */
export class LoadProducts {
  constructor(private readonly products: ProductRepository) {}

  execute(
    input: LoadProductsInput & { loadStock: true },
  ): Promise<CursorPage<ProductListItemWithStock, ProductCursor>>;
  execute(
    input?: LoadProductsInput & { loadStock?: false },
  ): Promise<CursorPage<ProductListItem, ProductCursor>>;
  execute(input?: LoadProductsInput): Promise<CursorPage<ProductListEntry, ProductCursor>>;
  execute({
    categoryId,
    onlyActive = true,
    search,
    loadStock = false,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadProductsInput = {}): Promise<CursorPage<ProductListEntry, ProductCursor>> {
    const term = search?.trim();
    return this.products.find(
      {
        onlyActive,
        withStock: loadStock,
        ...(categoryId !== undefined && { categoryId }),
        ...(term && { search: term }),
      },
      { pageSize, ...(cursor !== undefined && { after: cursor }) },
    );
  }
}
