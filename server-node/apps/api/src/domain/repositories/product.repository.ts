import type { Either } from "@/core/either";
import type { CursorPage, CursorPageRequest } from "@/core/pagination";
import type { Product } from "@/domain/entities/product.entity";
import type { CategoryNotFoundError } from "@/domain/errors/category.errors";
import type { SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import type { Sku } from "@/domain/value-objects/sku.vo";

/** O que pode dar errado ao gravar um produto por causa de outra escrita concorrente. */
export type ProductWriteError = SkuAlreadyInUseError | CategoryNotFoundError;

/** Chave de ordenação da listagem: o cursor da próxima página. */
export interface ProductCursor {
  name: string;
  id: string;
}

export interface ProductFilter {
  /** Só os produtos desta categoria (filhas diretas não entram). */
  categoryId?: string;
  /** true: só os que estão à venda (catálogo da loja). */
  onlyActive: boolean;
  /**
   * Busca textual no nome do produto ou no nome da categoria: cada palavra é o começo de uma
   * palavra do mesmo campo ("cami bran" encontra "Camiseta Branca"). Ausente ou sem
   * letras/dígitos = não filtra.
   */
  search?: string;
  /**
   * true: traz também o saldo (`stock`: físico, reservado, disponível) e o item vira
   * `ProductListItemWithStock`. A disponibilidade (`inStock`) vem sempre: o LEFT JOIN no
   * estoque acontece de qualquer jeito, o flag só decide se as quantidades saem.
   */
  withStock?: boolean;
}

/**
 * A categoria do produto como a listagem a traz (LEFT JOIN): só leitura, não é o agregado
 * `Category`. `null` se a categoria não for encontrada (a FK impede; o LEFT JOIN não promete).
 */
export interface ProductCategorySummary {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

/** Uma linha da listagem: o produto, a sua categoria e a disponibilidade. */
export interface ProductListItem {
  readonly product: Product;
  readonly category: ProductCategorySummary | null;
  /**
   * À venda e com saldo disponível (físico − reservado) > 0. Sem linha em `stock` = false. Só
   * "tem ou não tem": é a forma pública de ver o estoque. Leitura sem lock: foto do momento.
   */
  readonly inStock: boolean;
}

/**
 * O saldo do produto como a listagem a traz (LEFT JOIN em `stock`): só leitura, não é o
 * agregado `StockItem`. Leitura sem lock: foto do momento.
 */
export interface ProductStockSummary {
  readonly onHand: number;
  readonly reserved: number;
  /** Físico − reservado. */
  readonly available: number;
}

/** Uma linha da listagem com `withStock`: mais as quantidades do saldo. */
export interface ProductListItemWithStock extends ProductListItem {
  /** `null` = o produto não tem linha em `stock` (o LEFT JOIN não achou par). */
  readonly stock: ProductStockSummary | null;
}

/** Um item de `find`: com ou sem o estoque, conforme o `withStock` do filtro. */
export type ProductListEntry = ProductListItem | ProductListItemWithStock;

export interface ProductRepository {
  /**
   * Uma página dos produtos do filtro, cada um com a categoria e a disponibilidade (e as
   * quantidades do saldo, com `withStock`), ordenados por nome (`name, id`: o id desempata). O tipo do item segue o filtro:
   * `withStock: true` → `ProductListItemWithStock`; ausente/false → `ProductListItem`; um
   * `boolean` só conhecido em execução → a união dos dois.
   */
  find(
    filter: ProductFilter & { withStock: true },
    page: CursorPageRequest<ProductCursor>,
  ): Promise<CursorPage<ProductListItemWithStock, ProductCursor>>;
  find(
    filter: ProductFilter & { withStock?: false },
    page: CursorPageRequest<ProductCursor>,
  ): Promise<CursorPage<ProductListItem, ProductCursor>>;
  find(
    filter: ProductFilter,
    page: CursorPageRequest<ProductCursor>,
  ): Promise<CursorPage<ProductListEntry, ProductCursor>>;
  findById(id: string): Promise<Product | null>;
  /** Sem ordem garantida (como um `WHERE id IN (...)`); ids inexistentes são ignorados. */
  findByIds(ids: string[]): Promise<Product[]>;
  /** Recebe o VO (já normalizado em maiúsculas), igual ao que está gravado. */
  findBySku(sku: Sku): Promise<Product | null>;
  /**
   * Insere um produto novo. O caso de uso confere o SKU (findBySku) e a categoria antes, mas
   * uma requisição concorrente pode mudar isso entre a checagem e a escrita. O banco decide:
   * - SKU repetido → SkuAlreadyInUseError;
   * - categoria inexistente (ex.: apagada nesse meio-tempo) → CategoryNotFoundError.
   */
  create(product: Product): Promise<Either<ProductWriteError, void>>;
  /** Atualiza um produto existente (mesmas regras do create, ex.: changeCategory). */
  update(product: Product): Promise<Either<ProductWriteError, void>>;
}
