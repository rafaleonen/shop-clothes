import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from "./categories.api";
import { categoriesKeys } from "./categories.keys";
import {
  categoriesQueryOptions,
  categoryBySlugQueryOptions,
  categoryQueryOptions,
} from "./categories.queries";
import type { CategoriesListParams } from "./categories.types";

export function useCategories(params: CategoriesListParams = {}) {
  return useQuery(categoriesQueryOptions(params));
}

export function useCategory(id: string) {
  return useQuery(categoryQueryOptions(id));
}

export function useCategoryBySlug(slug: string) {
  return useQuery(categoryBySlugQueryOptions(slug));
}

/** Listas (qualquer filtro de `parentId`) e buscas por slug podem ter mudado. */
function invalidateListsAndSlugs(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: categoriesKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: categoriesKeys.slugs() }),
  ]);
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCategory,
    onSuccess: async (category) => {
      queryClient.setQueryData(categoriesKeys.detail(category.id), category);
      await invalidateListsAndSlugs(queryClient);
    },
  });
}

/** Renomeia, troca o slug e/ou move (`parentId: null` = raiz). */
export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateCategory,
    onSuccess: async (category) => {
      queryClient.setQueryData(categoriesKeys.detail(category.id), category);
      await invalidateListsAndSlugs(queryClient);
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteCategory,
    onSuccess: async (_data, id) => {
      queryClient.removeQueries({ queryKey: categoriesKeys.detail(id) });
      await invalidateListsAndSlugs(queryClient);
    },
  });
}
