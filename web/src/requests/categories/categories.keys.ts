import type { CategoriesListParams } from "./categories.types";

/** Chaves de cache das categorias. Tudo começa em `["categories"]`. */
export const categoriesKeys = {
  all: ["categories"] as const,
  lists: () => [...categoriesKeys.all, "list"] as const,
  list: (params: CategoriesListParams) =>
    [...categoriesKeys.lists(), params] as const,
  details: () => [...categoriesKeys.all, "detail"] as const,
  detail: (id: string) => [...categoriesKeys.details(), id] as const,
  slugs: () => [...categoriesKeys.all, "slug"] as const,
  bySlug: (slug: string) => [...categoriesKeys.slugs(), slug] as const,
};
