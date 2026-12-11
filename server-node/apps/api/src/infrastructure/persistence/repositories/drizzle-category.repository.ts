import type {
  CategoryRepository,
  CategoryWriteError,
} from "@/domain/repositories/category.repository";
import type { DB } from "../client";
import { categoryColumns } from "../columns";
import type { Category } from "@/domain/entities/category.entity";
import { left, right, type Either } from "@/core/either";
import {
  CategoryInUseError,
  CategoryNotFoundError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";
import { categories } from "../drizzle/schema";
import { CategoryMapper } from "../mappers/category.mapper";
import {
  getForeignKeyViolationConstraint,
  getUniqueViolationConstraint,
} from "../helpers/constraint-violation";
import { asc, eq, isNull, sql } from "drizzle-orm";

/** Nomes das constraints em contracts/db/migrations/0003_create_catalog_tables.sql. */
const SLUG_UNIQUE_CONSTRAINT = "categories_slug_key";
const PARENT_FOREIGN_KEY = "categories_parent_id_fkey";
const PRODUCT_CATEGORY_FOREIGN_KEY = "products_category_id_fkey";

/**
 * Limite de níveis na busca de ancestrais. A árvore não deveria ter ciclos (o
 * CategoryHierarchyService barra), mas, se um dado ruim criar um, a CTE recursiva não roda para sempre.
 */
const MAX_TREE_DEPTH = 100;

export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(private readonly db: DB) {}

  async find(): Promise<Category[]> {
    const rows = await this.db
      .select(categoryColumns)
      .from(categories)
      .orderBy(asc(categories.name));

    return rows.map((row) => CategoryMapper.toDomain(row));
  }

  async findById(id: string): Promise<Category | null> {
    const [row] = await this.db
      .select(categoryColumns)
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);

    return row ? CategoryMapper.toDomain(row) : null;
  }

  async findBySlug(slug: string): Promise<Category | null> {
    const [row] = await this.db
      .select(categoryColumns)
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1);

    return row ? CategoryMapper.toDomain(row) : null;
  }

  async findChildren(parentId: string | null): Promise<Category[]> {
    const rows = await this.db
      .select(categoryColumns)
      .from(categories)
      .where(
        parentId === null
          ? isNull(categories.parentId)
          : eq(categories.parentId, parentId),
      )
      .orderBy(asc(categories.name));

    return rows.map((row) => CategoryMapper.toDomain(row));
  }

  async findAncestorIds(id: string): Promise<string[]> {
    // Sobe a árvore pelo parent_id: cada passo pega o pai do anterior, até chegar na raiz (NULL).
    const { rows } = await this.db.execute<{ id: string }>(sql`
      WITH RECURSIVE ancestors (id, depth) AS (
        SELECT parent_id, 1 FROM categories WHERE id = ${id}
        UNION ALL
        SELECT c.parent_id, a.depth + 1
        FROM categories c
        JOIN ancestors a ON c.id = a.id
        WHERE a.depth < ${MAX_TREE_DEPTH}
      )
      SELECT id FROM ancestors WHERE id IS NOT NULL ORDER BY depth
    `);

    return rows.map((row) => row.id);
  }

  async create(category: Category): Promise<Either<CategoryWriteError, void>> {
    return this.write(category, async () => {
      await this.db
        .insert(categories)
        .values(CategoryMapper.toPersistence(category));
    });
  }

  async update(category: Category): Promise<Either<CategoryWriteError, void>> {
    const { id, ...changes } = CategoryMapper.toPersistence(category);

    return this.write(category, async () => {
      await this.db
        .update(categories)
        .set(changes)
        .where(eq(categories.id, id));
    });
  }

  async delete(id: string): Promise<Either<CategoryInUseError, void>> {
    try {
      await this.db.delete(categories).where(eq(categories.id, id));
      return right(undefined);
    } catch (error) {
      const constraint = getForeignKeyViolationConstraint(error);
      if (constraint === PARENT_FOREIGN_KEY) {
        return left(new CategoryInUseError(id, "children"));
      }
      if (constraint === PRODUCT_CATEGORY_FOREIGN_KEY) {
        return left(new CategoryInUseError(id, "products"));
      }
      throw error;
    }
  }

  /**
   * Executa a escrita e traduz as constraints em erro de domínio; qualquer outro erro sobe.
   * Dentro de uma transação, o Postgres já abortou a transação: o caso de uso deve desfazê-la.
   */
  private async write(
    category: Category,
    query: () => Promise<void>,
  ): Promise<Either<CategoryWriteError, void>> {
    try {
      await query();
      return right(undefined);
    } catch (error) {
      if (getUniqueViolationConstraint(error) === SLUG_UNIQUE_CONSTRAINT) {
        return left(new SlugAlreadyInUseError(category.slug.value));
      }
      if (
        category.parentId !== null &&
        getForeignKeyViolationConstraint(error) === PARENT_FOREIGN_KEY
      ) {
        return left(new CategoryNotFoundError(category.parentId));
      }
      throw error;
    }
  }
}
