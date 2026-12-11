import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

export type Category = ApiResponse<"/categories/{id}", "get">;

/** `parentId` ausente: todas; `"root"`: só as raízes; um id: as filhas diretas. */
export type CategoriesListParams = ApiQuery<"/categories", "get">;

/** `slug` opcional (gerado do nome); `parentId` null ou ausente: raiz. */
export type CreateCategoryInput = ApiBody<"/categories", "post">;
/** Campos opcionais; `parentId: null` move para a raiz. */
export type UpdateCategoryInput = ApiBody<"/categories/{id}", "patch">;
