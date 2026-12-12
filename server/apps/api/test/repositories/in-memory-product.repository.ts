import {
  paginateAfter,
  type CursorPage,
  type CursorPageRequest,
} from "@/core/pagination";
import { left, right, type Either } from "@/core/either";
import { Product } from "@/domain/entities/product.entity";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import { SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import type {
  ProductCursor,
  ProductFilter,
  ProductListEntry,
  ProductListItem,
  ProductListItemWithStock,
  ProductRepository,
  ProductWriteError,
} from "@/domain/repositories/product.repository";
import type { Sku } from "@/domain/value-objects/sku.vo";
import type { InMemoryCategoryRepository } from "./in-memory-category.repository";
import type { InMemoryStockRepository } from "./in-memory-stock.repository";
import { isSearchable, matchesSearch } from "./search";

/**
 * ProductRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias**: alterar a entidade sem chamar update não muda o "banco";
 * - SKU único (constraint products_sku_key) → SkuAlreadyInUseError;
 * - FK da categoria (products_category_id_fkey) → CategoryNotFoundError, **só se** receber o
 *   repositório de categorias; sem ele, a categoria não é conferida (testes só de produto);
 * - find ordenado por nome, com a categoria do repositório de categorias (como o LEFT JOIN;
 *   sem o repositório, `category: null`) e a busca textual de `matchesSearch` (sem radical);
 * - `inStock` (sempre) e `stock` (com `withStock`) vêm dos saldos do repositório ligado por
 *   `useStock` (como o LEFT JOIN; sem ele, ou sem o saldo do produto, `inStock: false` e
 *   `stock: null`);
 * - findByIds sem ordem garantida (devolve na ordem de inserção, não na dos ids);
 * - update não altera createdAt.
 */
export class InMemoryProductRepository implements ProductRepository {
  private readonly rows = new Map<string, Product>();
  private stock?: InMemoryStockRepository;

  constructor(
    products: Product[] = [],
    private readonly categories?: InMemoryCategoryRepository,
  ) {
    for (const p of products) this.rows.set(p.id, clone(p));
    // O outro lado da FK: categoria com produtos não pode ser apagada.
    if (categories) {
      categories.isReferencedByProduct = (categoryId) =>
        [...this.rows.values()].some((p) => p.categoryId === categoryId);
    }
  }

  /**
   * Liga o estoque lido pelo `find` com `withStock`. Fora do construtor porque o
   * InMemoryStockRepository já recebe este repositório (a FK do produto).
   */
  useStock(stock: InMemoryStockRepository): this {
    this.stock = stock;
    return this;
  }

  /** Cópias de tudo o que está gravado, para asserções. */
  get items(): Product[] {
    return [...this.rows.values()].map((p) => clone(p));
  }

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
  find(
    { categoryId, onlyActive, search, withStock = false }: ProductFilter,
    page: CursorPageRequest<ProductCursor>,
  ): Promise<CursorPage<ProductListEntry, ProductCursor>> {
    const keyOf = ({ product }: ProductListEntry): ProductCursor => ({
      name: product.name.value,
      id: product.id,
    });
    const compare = (a: ProductCursor, b: ProductCursor) =>
      a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    const categoriesById = new Map(
      (this.categories?.items ?? []).map((c) => [
        c.id,
        { id: c.id, name: c.name.value, slug: c.slug.value },
      ]),
    );

    const levels = new Map(
      (this.stock?.items ?? []).map((item) => [
        item.productId,
        { onHand: item.onHand.value, reserved: item.reserved.value, available: item.available.value },
      ]),
    );

    const matching = [...this.rows.values()]
      .filter((p) => categoryId === undefined || p.categoryId === categoryId)
      .filter((p) => !onlyActive || p.isActive)
      .map((p): ProductListEntry => {
        const stock = levels.get(p.id) ?? null;
        const item = {
          product: clone(p),
          category: categoriesById.get(p.categoryId) ?? null,
          inStock: p.isActive && (stock?.available ?? 0) > 0,
        };
        return withStock ? { ...item, stock } : item;
      })
      .filter(
        ({ product, category }) =>
          !isSearchable(search) ||
          matchesSearch(search, product.name.value) ||
          (category !== null && matchesSearch(search, category.name)),
      )
      .sort((a, b) => compare(keyOf(a), keyOf(b)));
    return Promise.resolve(paginateAfter(matching, page, keyOf, compare));
  }

  findById(id: string): Promise<Product | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row ? clone(row) : null);
  }

  findByIds(ids: string[]): Promise<Product[]> {
    const wanted = new Set(ids);
    return Promise.resolve(
      [...this.rows.values()]
        .filter((p) => wanted.has(p.id))
        .map((p) => clone(p)),
    );
  }

  findBySku(sku: Sku): Promise<Product | null> {
    const row = [...this.rows.values()].find((p) => p.sku.equals(sku));
    return Promise.resolve(row ? clone(row) : null);
  }

  create(product: Product): Promise<Either<ProductWriteError, void>> {
    if (this.rows.has(product.id)) {
      throw new Error(`Produto ${product.id} já existe (PK duplicada)`);
    }
    return Promise.resolve(this.write(product, product.createdAt));
  }

  update(product: Product): Promise<Either<ProductWriteError, void>> {
    const current = this.rows.get(product.id);
    // Como um UPDATE ... WHERE id: sem a linha, não faz nada.
    if (!current) return Promise.resolve(right(undefined));
    return Promise.resolve(this.write(product, current.createdAt));
  }

  private write(
    product: Product,
    createdAt: Date,
  ): Either<ProductWriteError, void> {
    const skuTaken = [...this.rows.values()].some(
      (p) => p.id !== product.id && p.sku.equals(product.sku),
    );
    if (skuTaken) return left(new SkuAlreadyInUseError(product.sku.value));

    if (this.categories && !this.categories.has(product.categoryId)) {
      return left(new CategoryNotFoundError(product.categoryId));
    }

    this.rows.set(product.id, clone(product, createdAt));
    return right(undefined);
  }
}

function clone(product: Product, createdAt = product.createdAt): Product {
  return Product.restore(product.id, {
    categoryId: product.categoryId,
    sku: product.sku,
    name: product.name,
    description: product.description,
    price: product.price,
    imageUrl: product.imageUrl,
    active: product.isActive,
    createdAt,
    updatedAt: product.updatedAt,
  });
}
