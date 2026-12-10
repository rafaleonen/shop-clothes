import { left, right, type Either } from "@/core/either";
import type { Category } from "@/domain/entities/category.entity";
import {
  CategoryNotFoundError,
  SlugAlreadyInUseError,
  type InvalidCategoryParentError,
} from "@/domain/errors/category.errors";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { CategoryHierarchyService } from "@/domain/services/category-hierarchy.service";
import { CategoryName } from "@/domain/value-objects/category-name.vo";
import { Slug } from "@/domain/value-objects/slug.vo";

/** Atualização parcial: campo ausente não muda. */
export interface UpdateCategoryInput {
  categoryId: string;
  name?: string;
  slug?: string;
  /** null = mover para a raiz. */
  parentId?: string | null;
}

export type UpdateCategoryError =
  | CategoryNotFoundError
  | InvalidValueError
  | SlugAlreadyInUseError
  | InvalidCategoryParentError;

/**
 * Renomeia, troca o slug e/ou move a categoria na árvore.
 *
 * Limite conhecido: dois movimentos concorrentes (A para dentro de B e B para dentro de A, ao
 * mesmo tempo) passam cada um pela checagem de ciclo. Para barrar, rodaria numa UnitOfWork
 * com lock na árvore (ex.: pg_advisory_xact_lock). Para um admin só, o risco é aceitável.
 */
export class UpdateCategory {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly hierarchy: CategoryHierarchyService,
  ) {}

  async execute(
    input: UpdateCategoryInput,
  ): Promise<Either<UpdateCategoryError, Category>> {
    const category = await this.categories.findById(input.categoryId);
    if (!category) return left(new CategoryNotFoundError(input.categoryId));

    if (input.name !== undefined) {
      const name = CategoryName.of(input.name);
      if (name.isLeft()) return left(name.value);
      category.rename(name.value);
    }

    if (input.slug !== undefined) {
      const slug = Slug.of(input.slug);
      if (slug.isLeft()) return left(slug.value);

      const owner = await this.categories.findBySlug(slug.value.value);
      if (owner && owner.id !== category.id) {
        return left(new SlugAlreadyInUseError(slug.value.value));
      }
      category.changeSlug(slug.value);
    }

    if (input.parentId !== undefined && input.parentId !== category.parentId) {
      const moved = await this.move(category, input.parentId);
      if (moved.isLeft()) return left(moved.value);
    }

    const updated = await this.categories.update(category);
    if (updated.isLeft()) return left(updated.value);

    return right(category);
  }

  private async move(
    category: Category,
    parentId: string | null,
  ): Promise<Either<CategoryNotFoundError | InvalidCategoryParentError, void>> {
    if (parentId === null) return this.hierarchy.move(category, null, []);

    const newParent = await this.categories.findById(parentId);
    if (!newParent) return left(new CategoryNotFoundError(parentId));

    const ancestorIds = await this.categories.findAncestorIds(newParent.id);
    return this.hierarchy.move(category, newParent, ancestorIds);
  }
}
