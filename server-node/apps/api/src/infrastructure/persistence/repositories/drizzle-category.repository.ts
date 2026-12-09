import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { DB } from "../client";
import type { Category } from "@/domain/entities/category.entity";
import { left, right, type Either } from "@/core/either";
import { SlugAlreadyInUseError } from "@/domain/errors/category.errors";
import { categories } from "../drizzle/schema";
import { CategoryMapper } from "../mappers/category.mapper";
import { getUniqueViolationConstraint } from "../helpers/constraint-violation";
import { asc, eq, isNull } from "drizzle-orm";

/** Nome da constraint em contracts/db/migrations/0003_create_catalog_tables.sql. */
const SLUG_UNIQUE_CONSTRAINT = "categories_slug_key";

export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(private readonly db: DB) {}

  async create(
    category: Category,
  ): Promise<Either<SlugAlreadyInUseError, void>> {
    return this.write(category, async () => {
      await this.db
        .insert(categories)
        .values(CategoryMapper.toPersistence(category));
    });
  }

  async findById(id: string): Promise<Category | null> {
    const [row] = await this.db
      .select()
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);

    return row ? CategoryMapper.toDomain(row) : null;
  }

  async findBySlug(slug: string): Promise<Category | null> {
    const [row] = await this.db
      .select()
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1);

    return row ? CategoryMapper.toDomain(row) : null;
  }

  async findChildren(parentId: string | null): Promise<Category[]> {
    const rows = await this.db
      .select()
      .from(categories)
      .where(
        parentId === null
          ? isNull(categories.parentId)
          : eq(categories.parentId, parentId),
      )
      .orderBy(asc(categories.name));

    return rows.map((row) => CategoryMapper.toDomain(row));
  }

  async update(
    category: Category,
  ): Promise<Either<SlugAlreadyInUseError, void>> {
    const { id, ...changes } = CategoryMapper.toPersistence(category);

    return this.write(category, async () => {
      await this.db
        .update(categories)
        .set(changes)
        .where(eq(categories.id, id));
    });
  }

  /**
   * Executa a escrita e traduz o unique do slug em erro de domínio; qualquer outro erro sobe.
   * Dentro de uma transação, o Postgres já abortou a transação: o caso de uso deve desfazê-la.
   */
  private async write(
    category: Category,
    query: () => Promise<void>,
  ): Promise<Either<SlugAlreadyInUseError, void>> {
    try {
      await query();
      return right(undefined);
    } catch (error) {
      if (getUniqueViolationConstraint(error) === SLUG_UNIQUE_CONSTRAINT) {
        return left(new SlugAlreadyInUseError(category.slug.value));
      }
      throw error;
    }
  }
}
