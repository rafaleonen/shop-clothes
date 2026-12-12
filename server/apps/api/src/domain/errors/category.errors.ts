import { DomainError } from "@/core/error";

export class CategoryNotFoundError extends DomainError {
  readonly code = "category_not_found";
  readonly kind = "not_found" as const;
  constructor(categoryId: string) {
    super(`Categoria não encontrada: ${categoryId}`);
  }
}

export class InvalidCategoryParentError extends DomainError {
  readonly code = "invalid_category_parent";
  readonly kind = "validation" as const;
  constructor(categoryId: string, parentId: string) {
    super(
      `A categoria ${categoryId} não pode ficar dentro de ${parentId}: isso criaria um ciclo`,
    );
  }
}

export class SlugAlreadyInUseError extends DomainError {
  readonly code = "slug_already_in_use";
  readonly kind = "conflict" as const;
  constructor(slug: string) {
    super(`Slug já está em uso: ${slug}`);
  }
}

/** O que impede apagar a categoria (FKs com ON DELETE RESTRICT). */
export type CategoryInUseReason = "children" | "products";

export class CategoryInUseError extends DomainError {
  readonly code = "category_in_use";
  readonly kind = "conflict" as const;
  constructor(
    categoryId: string,
    readonly reason: CategoryInUseReason,
  ) {
    super(
      reason === "children"
        ? `A categoria ${categoryId} tem subcategorias: mova ou apague as filhas antes`
        : `A categoria ${categoryId} tem produtos: mova os produtos antes`,
    );
  }
}
