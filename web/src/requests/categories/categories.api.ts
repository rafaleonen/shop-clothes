import { apiRequest } from "../../shared/api";
import type {
  CategoriesListParams,
  Category,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./categories.types";

// Leitura pública: sem token.

/** A árvore é pequena e não é paginada: devolve a lista inteira. */
export function listCategories(
  params: CategoriesListParams = {},
  signal?: AbortSignal,
) {
  return apiRequest<Category[]>("/categories", { query: params, signal });
}

export function getCategoryById(id: string, signal?: AbortSignal) {
  return apiRequest<Category>(`/categories/${encodeURIComponent(id)}`, {
    signal,
  });
}

export function getCategoryBySlug(slug: string, signal?: AbortSignal) {
  return apiRequest<Category>(`/categories/slug/${encodeURIComponent(slug)}`, {
    signal,
  });
}

// Escrita: painel (token `admin`).

/** Responde 201 com a categoria criada. */
export function createCategory(input: CreateCategoryInput) {
  return apiRequest<Category>("/categories", {
    method: "POST",
    body: input,
    audience: "admin",
  });
}

export function updateCategory({
  id,
  input,
}: {
  id: string;
  input: UpdateCategoryInput;
}) {
  return apiRequest<Category>(`/categories/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: input,
    audience: "admin",
  });
}

/** Responde 204. Categoria com subcategorias ou produtos dá 409. */
export function deleteCategory(id: string) {
  return apiRequest<void>(`/categories/${encodeURIComponent(id)}`, {
    method: "DELETE",
    audience: "admin",
  });
}
