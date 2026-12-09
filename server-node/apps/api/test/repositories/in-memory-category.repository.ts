import { left, right, type Either } from "@/core/either";
import { Category } from "@/domain/entities/category.entity";
import { SlugAlreadyInUseError } from "@/domain/errors/category.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";

/**
 * CategoryRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias**: alterar a entidade sem chamar update não muda o "banco";
 * - slug único (constraint categories_slug_key) → SlugAlreadyInUseError;
 * - findChildren ordenado por nome.
 */
export class InMemoryCategoryRepository implements CategoryRepository {
  private readonly rows = new Map<string, Category>();

  constructor(categories: Category[] = []) {
    for (const c of categories) this.rows.set(c.id, clone(c));
  }

  /** Cópias de tudo o que está gravado, para asserções. */
  get items(): Category[] {
    return [...this.rows.values()].map(clone);
  }

  /** Síncrono, para outros fakes imitarem a FK (ex.: products.category_id). */
  has(id: string): boolean {
    return this.rows.has(id);
  }

  findById(id: string): Promise<Category | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row ? clone(row) : null);
  }

  findBySlug(slug: string): Promise<Category | null> {
    const row = [...this.rows.values()].find((c) => c.slug.value === slug);
    return Promise.resolve(row ? clone(row) : null);
  }

  findChildren(parentId: string | null): Promise<Category[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter((c) => c.parentId === parentId)
        .sort((a, b) => a.name.value.localeCompare(b.name.value))
        .map(clone),
    );
  }

  create(category: Category): Promise<Either<SlugAlreadyInUseError, void>> {
    if (this.rows.has(category.id)) {
      throw new Error(`Categoria ${category.id} já existe (PK duplicada)`);
    }
    return Promise.resolve(this.write(category));
  }

  update(category: Category): Promise<Either<SlugAlreadyInUseError, void>> {
    // Como um UPDATE ... WHERE id: sem a linha, não faz nada.
    if (!this.rows.has(category.id)) return Promise.resolve(right(undefined));
    return Promise.resolve(this.write(category));
  }

  private write(category: Category): Either<SlugAlreadyInUseError, void> {
    const slugTaken = [...this.rows.values()].some(
      (c) => c.id !== category.id && c.slug.equals(category.slug),
    );
    if (slugTaken) return left(new SlugAlreadyInUseError(category.slug.value));

    this.rows.set(category.id, clone(category));
    return right(undefined);
  }
}

function clone(category: Category): Category {
  return Category.restore(category.id, {
    name: category.name,
    slug: category.slug,
    parentId: category.parentId,
  });
}
