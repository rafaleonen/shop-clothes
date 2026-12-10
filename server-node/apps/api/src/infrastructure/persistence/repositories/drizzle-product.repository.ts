import type { ProductRepository } from "@/domain/repositories/product.repository";
import type { DB } from "../client";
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
  ProductWriteError,
} from "@/domain/repositories/product.repository";
import { products } from "../drizzle/schema";
import { ProductMapper } from "../mappers/product.mapper";
import {
  getForeignKeyViolationConstraint,
  getUniqueViolationConstraint,
} from "../helpers/constraint-violation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

/** Nomes das constraints em contracts/db/migrations/0003_create_catalog_tables.sql. */
const SKU_UNIQUE_CONSTRAINT = "products_sku_key";
const CATEGORY_FOREIGN_KEY = "products_category_id_fkey";

export class DrizzleProductRepository implements ProductRepository {
  constructor(private readonly db: DB) {}

  async find(
    { categoryId, onlyActive }: ProductFilter,
    { after, pageSize }: CursorPageRequest<ProductCursor>,
  ): Promise<CursorPage<Product, ProductCursor>> {
    const rows = await this.db
      .select()
      .from(products)
      .where(
        and(
          categoryId === undefined ? undefined : eq(products.categoryId, categoryId),
          onlyActive ? eq(products.active, true) : undefined,
          // Keyset: logo depois do último item da página anterior, na mesma ordem do ORDER BY.
          after === undefined
            ? undefined
            : sql`(${products.name}, ${products.id}) > (${after.name}, ${after.id})`,
        ),
      )
      .orderBy(asc(products.name), asc(products.id)) // id desempata: chave única
      .limit(pageSize + 1); // o item a mais só diz se há próxima página

    return cursorPageOf(
      rows.map((row) => ProductMapper.toDomain(row)),
      pageSize,
      (product) => ({ name: product.name.value, id: product.id }),
    );
  }

  async findById(id: string): Promise<Product | null> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    return row ? ProductMapper.toDomain(row) : null;
  }

  async findByIds(ids: string[]): Promise<Product[]> {
    if (ids.length === 0) return []; // evita ir ao banco com um IN vazio

    const rows = await this.db
      .select()
      .from(products)
      .where(inArray(products.id, [...new Set(ids)]));

    return rows.map((row) => ProductMapper.toDomain(row));
  }

  async findBySku(sku: Sku): Promise<Product | null> {
    const [row] = await this.db
      .select()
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
