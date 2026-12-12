import { left, type Either } from "@/core/either";
import type { Category } from "@/domain/entities/category.entity";
import { InvalidCategoryParentError } from "@/domain/errors/category.errors";

/**
 * Move uma categoria na árvore sem criar ciclos.
 *
 * A Category sozinha só consegue barrar virar pai de si mesma. Um ciclo mais longo
 * (mover A para dentro de B quando B já está dentro de A) depende da árvore inteira.
 *
 * Puro: o caso de uso carrega a nova categoria pai e os ids dos ancestrais dela
 * (ex.: com uma CTE recursiva no repositório) e passa aqui.
 */
export class CategoryHierarchyService {
  /**
   * @param newParent a nova categoria pai, ou null para virar raiz.
   * @param ancestorIdsOfNewParent ids acima do novo pai, até a raiz (sem incluir o próprio pai).
   */
  move(
    category: Category,
    newParent: Category | null,
    ancestorIdsOfNewParent: readonly string[],
  ): Either<InvalidCategoryParentError, void> {
    if (newParent && ancestorIdsOfNewParent.includes(category.id)) {
      return left(new InvalidCategoryParentError(category.id, newParent.id));
    }
    return category.moveTo(newParent?.id ?? null);
  }
}
