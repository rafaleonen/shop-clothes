import type { Category } from "@/domain/entities/category.entity";
import type { CategoryRepository } from "@/domain/repositories/category.repository";

export interface LoadCategoriesInput {
  /**
   * Filtro pelo pai:
   * - ausente → todas as categorias;
   * - null → só as raízes;
   * - id → as filhas diretas dessa categoria (id inexistente → lista vazia).
   */
  parentId?: string | null;
}

/** Ordenadas por nome. */
export class LoadCategories {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(input: LoadCategoriesInput = {}): Promise<Category[]> {
    if (input.parentId === undefined) return this.categories.find();
    return this.categories.findChildren(input.parentId);
  }
}
