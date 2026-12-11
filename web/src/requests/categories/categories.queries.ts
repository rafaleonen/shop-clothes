import { queryOptions } from "@tanstack/react-query";
import {
  getCategoryById,
  getCategoryBySlug,
  listCategories,
} from "./categories.api";
import { categoriesKeys } from "./categories.keys";
import type { CategoriesListParams } from "./categories.types";

export function categoriesQueryOptions(params: CategoriesListParams = {}) {
  return queryOptions({
    queryKey: categoriesKeys.list(params),
    queryFn: ({ signal }) => listCategories(params, signal),
  });
}

export function categoryQueryOptions(id: string) {
  return queryOptions({
    queryKey: categoriesKeys.detail(id),
    queryFn: ({ signal }) => getCategoryById(id, signal),
    enabled: id !== "",
  });
}

export function categoryBySlugQueryOptions(slug: string) {
  return queryOptions({
    queryKey: categoriesKeys.bySlug(slug),
    queryFn: ({ signal }) => getCategoryBySlug(slug, signal),
    enabled: slug !== "",
  });
}
