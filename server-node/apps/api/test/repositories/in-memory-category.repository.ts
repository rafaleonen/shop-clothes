import { left, right, type Either } from "@/core/either";
import { Category } from "@/domain/entities/category.entity";
import {
  CategoryInUseError,
  CategoryNotFoundError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";
import type {
  CategoryRepository,
  CategoryWriteError,
} from "@/domain/repositories/category.repository";

/**
 * CategoryRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias**: alterar a entidade sem chamar update não muda o "banco";
 * - slug único (constraint categories_slug_key) → SlugAlreadyInUseError;
 * - FK do pai (categories_parent_id_fkey): pai inexistente → CategoryNotFoundError; apagar
 *   categoria com filhas → CategoryInUseError("children");
 * - FK dos produtos (products_category_id_fkey) → CategoryInUseError("products"), **só se** um
 *   InMemoryProductRepository receber este repositório (ele liga `isReferencedByProduct`);
 * - find e findChildren ordenados por nome.
 */
export class InMemoryCategoryRepository implements CategoryRepository {
  private readonly rows = new Map<string, Category>();

  /** Imita a FK products.category_id. Quem liga é o InMemoryProductRepository. */
  isReferencedByProduct: (categoryId: string) => boolean = () => false;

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

  find(): Promise<Category[]> {
    return Promise.resolve(byName([...this.rows.values()]));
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
      byName([...this.rows.values()].filter((c) => c.parentId === parentId)),
    );
  }

  findAncestorIds(id: string): Promise<string[]> {
    const ids: string[] = [];
    let parentId = this.rows.get(id)?.parentId ?? null;
    // `!ids.includes`: mesma proteção contra ciclo do limite de profundidade da CTE.
    while (parentId !== null && !ids.includes(parentId)) {
      ids.push(parentId);
      parentId = this.rows.get(parentId)?.parentId ?? null;
    }
    return Promise.resolve(ids);
  }

  create(category: Category): Promise<Either<CategoryWriteError, void>> {
    if (this.rows.has(category.id)) {
      throw new Error(`Categoria ${category.id} já existe (PK duplicada)`);
    }
    return Promise.resolve(this.write(category));
  }

  update(category: Category): Promise<Either<CategoryWriteError, void>> {
    // Como um UPDATE ... WHERE id: sem a linha, não faz nada.
    if (!this.rows.has(category.id)) return Promise.resolve(right(undefined));
    return Promise.resolve(this.write(category));
  }

  delete(id: string): Promise<Either<CategoryInUseError, void>> {
    const hasChildren = [...this.rows.values()].some((c) => c.parentId === id);
    if (hasChildren) {
      return Promise.resolve(left(new CategoryInUseError(id, "children")));
    }
    if (this.isReferencedByProduct(id)) {
      return Promise.resolve(left(new CategoryInUseError(id, "products")));
    }
    this.rows.delete(id);
    return Promise.resolve(right(undefined));
  }

  private write(category: Category): Either<CategoryWriteError, void> {
    const slugTaken = [...this.rows.values()].some(
      (c) => c.id !== category.id && c.slug.equals(category.slug),
    );
    if (slugTaken) return left(new SlugAlreadyInUseError(category.slug.value));

    if (category.parentId !== null && !this.rows.has(category.parentId)) {
      return left(new CategoryNotFoundError(category.parentId));
    }

    this.rows.set(category.id, clone(category));
    return right(undefined);
  }
}

function byName(categories: Category[]): Category[] {
  return categories
    .sort((a, b) => a.name.value.localeCompare(b.name.value))
    .map(clone);
}

function clone(category: Category): Category {
  return Category.restore(category.id, {
    name: category.name,
    slug: category.slug,
    parentId: category.parentId,
  });
}
