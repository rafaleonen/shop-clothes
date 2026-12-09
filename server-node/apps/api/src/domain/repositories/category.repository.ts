import type { Either } from "@/core/either";
import type { Category } from "@/domain/entities/category.entity";
import type { SlugAlreadyInUseError } from "@/domain/errors/category.errors";

export interface CategoryRepository {
  findById(id: string): Promise<Category | null>;
  findBySlug(slug: string): Promise<Category | null>;
  /** Filhas diretas; null = categorias raiz. */
  findChildren(parentId: string | null): Promise<Category[]>;
  /**
   * Insere uma categoria nova. O caso de uso confere o slug antes (findBySlug), mas duas
   * requisições concorrentes podem passar pela checagem: o unique do banco decide, e o
   * perdedor recebe SlugAlreadyInUseError.
   */
  create(category: Category): Promise<Either<SlugAlreadyInUseError, void>>;
  /** Atualiza uma categoria existente (mesma regra de slug do create). */
  update(category: Category): Promise<Either<SlugAlreadyInUseError, void>>;
}
