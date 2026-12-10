import { left, right, type Either } from "@/core/either";
import type { Category } from "@/domain/entities/category.entity";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";

export interface LoadCategoryByIdInput {
  categoryId: string;
}

export class LoadCategoryById {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(
    input: LoadCategoryByIdInput,
  ): Promise<Either<CategoryNotFoundError, Category>> {
    const category = await this.categories.findById(input.categoryId);
    if (!category) return left(new CategoryNotFoundError(input.categoryId));

    return right(category);
  }
}
