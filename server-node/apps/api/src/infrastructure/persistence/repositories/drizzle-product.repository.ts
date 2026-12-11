import type { ProductRepository } from "@/domain/repositories/product.repository";
import type { DB } from "../client";
import { productColumns } from "../columns";
import type { Product } from "@/domain/entities/product.entity";
import type { Sku } from "@/domain/value-objects/sku.vo";
import { left, right, type Either } from "@/core/either";
import {
  cursorPageOf,
  type CursorPage,
  type CursorPageRequest,
} from "@/core/pagination";
import { SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import type {
  ProductCursor,
  ProductFilter,
  ProductListEntry,
  ProductListItem,
  ProductListItemWithStock,
  ProductWriteError,
} from "@/domain/repositories/product.repository";
import { categories, products, stock } from "../drizzle/schema";
import { matchesTsQuery, prefixTsQuery } from "../helpers/full-text-search";
import { ProductMapper } from "../mappers/product.mapper";
import {
  getForeignKeyViolationConstraint,
  getUniqueViolationConstraint,
} from "../helpers/constraint-violation";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";

/** Nomes das constraints em contracts/db/migrations/0003_create_catalog_tables.sql. */
const SKU_UNIQUE_CONSTRAINT = "products_sku_key";
const CATEGORY_FOREIGN_KEY = "products_category_id_fkey";

export class DrizzleProductRepository implements ProductRepository {
  constructor(private readonly db: DB) {}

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
  async find(
    { categoryId, onlyActive, search, withStock = false }: ProductFilter,
    { after, pageSize }: CursorPageRequest<ProductCursor>,
  ): Promise<CursorPage<ProductListEntry, ProductCursor>> {
    const query = search === undefined ? null : prefixTsQuery(search);

    const rows = await this.db
      .select({
        product: productColumns,
        category: { id: categories.id, name: categories.name, slug: categories.slug },
        // LEFT JOIN: NULL = produto sem linha em `stock` (on_hand é NOT NULL na tabela).
        onHand: stock.onHand,
        reserved: stock.reserved,
      })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      // Sempre: o `inStock` é público e sai em toda listagem; `withStock` só decide se as
      // quantidades saem junto.
      .leftJoin(stock, eq(stock.productId, products.id))
      .where(
        and(
          categoryId === undefined ? undefined : eq(products.categoryId, categoryId),
          onlyActive ? eq(products.active, true) : undefined,
          query === null
            ? undefined
            : or(
                matchesTsQuery(products.nameSearch, "portuguese", query),
                // A categoria é buscada à parte e vira uma lista de ids (InitPlan, roda uma vez):
                // `category_id = ANY(...)` usa o índice de products.category_id e entra no
                // BitmapOr com o GIN do nome. Um OR direto com `categories.name_search` (a
                // tabela do JOIN) obrigaria a ler todos os produtos.
                sql`${products.categoryId} = ANY(ARRAY(
                  SELECT c.id FROM categories c
                  WHERE ${matchesTsQuery(sql`c.name_search`, "portuguese", query)}
                ))`,
              ),
          // Keyset: logo depois do último item da página anterior, na mesma ordem do ORDER BY.
          after === undefined
            ? undefined
            : sql`(${products.name}, ${products.id}) > (${after.name}, ${after.id})`,
        ),
      )
      .orderBy(asc(products.name), asc(products.id)) // id desempata: chave única
      .limit(pageSize + 1); // o item a mais só diz se há próxima página

    return cursorPageOf(
      rows.map((row): ProductListEntry => {
        const product = ProductMapper.toDomain(row.product);
        const stockSummary =
          row.onHand === null || row.reserved === null
            ? null
            : { onHand: row.onHand, reserved: row.reserved, available: row.onHand - row.reserved };
        const item = {
          product,
          category: row.category,
          inStock: product.isActive && (stockSummary?.available ?? 0) > 0,
        };
        return withStock ? { ...item, stock: stockSummary } : item;
      }),
      pageSize,
      ({ product }) => ({ name: product.name.value, id: product.id }),
    );
  }

  async findById(id: string): Promise<Product | null> {
    const [row] = await this.db
      .select(productColumns)
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    return row ? ProductMapper.toDomain(row) : null;
  }

  async findByIds(ids: string[]): Promise<Product[]> {
    if (ids.length === 0) return []; // evita ir ao banco com um IN vazio

    const rows = await this.db
      .select(productColumns)
      .from(products)
      .where(inArray(products.id, [...new Set(ids)]));

    return rows.map((row) => ProductMapper.toDomain(row));
  }

  async findBySku(sku: Sku): Promise<Product | null> {
    const [row] = await this.db
      .select(productColumns)
      .from(products)
      .where(eq(products.sku, sku.value))
      .limit(1);

    return row ? ProductMapper.toDomain(row) : null;
  }

  async create(product: Product): Promise<Either<ProductWriteError, void>> {
    return this.write(product, async () => {
      await this.db
        .insert(products)
        .values(ProductMapper.toPersistence(product));
    });
  }

  async update(product: Product): Promise<Either<ProductWriteError, void>> {
    // id fica no WHERE; createdAt não muda depois do cadastro.
    const {
      id,
      createdAt: _createdAt,
      ...changes
    } = ProductMapper.toPersistence(product);

    return this.write(product, async () => {
      await this.db.update(products).set(changes).where(eq(products.id, id));
    });
  }

  /**
   * Executa a escrita e traduz as constraints em erro de domínio; qualquer outro erro sobe.
   * - unique do SKU → SkuAlreadyInUseError;
   * - FK da categoria (não existe, ou foi apagada entre a checagem do caso de uso e a escrita)
   *   → CategoryNotFoundError.
   * Dentro de uma transação, o Postgres já abortou a transação: o caso de uso deve desfazê-la.
   */
  private async write(
    product: Product,
    query: () => Promise<void>,
  ): Promise<Either<ProductWriteError, void>> {
    try {
      await query();
      return right(undefined);
    } catch (error) {
      if (getUniqueViolationConstraint(error) === SKU_UNIQUE_CONSTRAINT) {
        return left(new SkuAlreadyInUseError(product.sku.value));
      }
      if (getForeignKeyViolationConstraint(error) === CATEGORY_FOREIGN_KEY) {
        return left(new CategoryNotFoundError(product.categoryId));
      }
      throw error;
    }
  }
}
