import type { Category } from "@/domain/entities/category.entity";
import type { CategoryResponse } from "@/presentation/schemas/category.schemas";

/** Entidade → JSON da API. VOs viram primitivos; nada de domínio vaza para o HTTP. */
export const CategoryPresenter = {
  toHttp(category: Category): CategoryResponse {
    return {
      id: category.id,
      name: category.name.value,
      slug: category.slug.value,
      parentId: category.parentId,
    };
  },
};
