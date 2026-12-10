import { left, type Either } from "@/core/either";
import {
  type CategoryInUseError,
  CategoryNotFoundError,
} from "@/domain/errors/category.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";

export interface DeleteCategoryInput {
  categoryId: string;
}

export type DeleteCategoryError = CategoryNotFoundError | CategoryInUseError;

/**
 * Apaga uma categoria vazia. Com subcategorias ou produtos → CategoryInUseError: o banco
 * (FKs RESTRICT) decide, então não há checagem antecipada que possa ficar desatualizada.
 */
export class DeleteCategory {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(
    input: DeleteCategoryInput,
  ): Promise<Either<DeleteCategoryError, void>> {
    const category = await this.categories.findById(input.categoryId);
    if (!category) return left(new CategoryNotFoundError(input.categoryId));

    return this.categories.delete(category.id);
  }
}
