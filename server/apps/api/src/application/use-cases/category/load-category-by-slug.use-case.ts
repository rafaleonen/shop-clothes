import { left, right, type Either } from "@/core/either";
import type { Category } from "@/domain/entities/category.entity";
import { CategoryNotFoundError } from "@/domain/errors/category.errors";
import type { CategoryRepository } from "@/domain/repositories/category.repository";

export interface LoadCategoryBySlugInput {
  slug: string;
}

export class LoadCategoryBySlug {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(
    input: LoadCategoryBySlugInput,
  ): Promise<Either<CategoryNotFoundError, Category>> {
    // Sem validar com Slug.of: um slug malformado simplesmente não existe (404, não 422).
    const category = await this.categories.findBySlug(input.slug);
    if (!category) return left(new CategoryNotFoundError(input.slug));

    return right(category);
  }
}
