import type { Category } from "@/domain/entities/category.entity";

export interface CategoryRepository {
  findById(id: string): Promise<Category | null>;
  findBySlug(slug: string): Promise<Category | null>;
  /** Filhas diretas; null = categorias raiz. */
  findChildren(parentId: string | null): Promise<Category[]>;
  /** Insere uma categoria nova. */
  create(category: Category): Promise<void>;
  /** Atualiza uma categoria existente. */
  update(category: Category): Promise<void>;
}
