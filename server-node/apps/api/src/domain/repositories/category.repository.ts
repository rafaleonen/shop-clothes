import type { Either } from "@/core/either";
import type { Category } from "@/domain/entities/category.entity";
import type {
  CategoryInUseError,
  CategoryNotFoundError,
  SlugAlreadyInUseError,
} from "@/domain/errors/category.errors";

/** O que pode dar errado ao gravar uma categoria por causa de outra escrita concorrente. */
export type CategoryWriteError = SlugAlreadyInUseError | CategoryNotFoundError;

export interface CategoryRepository {
  /** Todas as categorias, ordenadas por nome. */
  find(): Promise<Category[]>;
  findById(id: string): Promise<Category | null>;
  findBySlug(slug: string): Promise<Category | null>;
  /** Filhas diretas; null = categorias raiz. */
  findChildren(parentId: string | null): Promise<Category[]>;
  /**
   * Ids acima da categoria até a raiz, do pai direto para cima (sem incluir a própria).
   * Categoria raiz ou inexistente → []. Alimenta o CategoryHierarchyService.
   */
  findAncestorIds(id: string): Promise<string[]>;
  /**
   * Insere uma categoria nova. O caso de uso confere o slug e o pai antes, mas uma requisição
   * concorrente pode mudar isso entre a checagem e a escrita. O banco decide:
   * - slug repetido → SlugAlreadyInUseError;
   * - pai inexistente (ex.: apagado nesse meio-tempo) → CategoryNotFoundError.
   */
  create(category: Category): Promise<Either<CategoryWriteError, void>>;
  /** Atualiza uma categoria existente (mesmas regras do create). */
  update(category: Category): Promise<Either<CategoryWriteError, void>>;
  /**
   * Apaga a categoria. As FKs são RESTRICT: com filhas ou produtos → CategoryInUseError.
   * Categoria inexistente não faz nada (como um DELETE ... WHERE id).
   */
  delete(id: string): Promise<Either<CategoryInUseError, void>>;
}
