import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

/** Usuário como a API devolve (nunca traz a senha). */
export type User = ApiResponse<"/users/me", "get">;
export type UserRole = User["role"];

export type UpdateMeInput = ApiBody<"/users/me", "patch">;
export type ChangeMyPasswordInput = ApiBody<"/users/me/password", "patch">;

export type UsersPage = ApiResponse<"/users", "get">;
/** Filtros da listagem do painel; o `cursor` é controlado pela query infinita. */
export type UsersListParams = Omit<ApiQuery<"/users", "get">, "cursor">;
