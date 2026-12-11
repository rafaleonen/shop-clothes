import type { UsersListParams, UsersPageParams } from "./users.types";

/** Chaves de cache dos usuários. Tudo começa em `["users"]` para invalidar de uma vez. */
export const usersKeys = {
  all: ["users"] as const,
  me: () => [...usersKeys.all, "me"] as const,
  lists: () => [...usersKeys.all, "list"] as const,
  list: (params: UsersListParams) => [...usersKeys.lists(), params] as const,
  /** Uma página avulsa (paginação anterior/próxima); fica sob `lists()` para invalidar junto. */
  page: (params: UsersPageParams) =>
    [...usersKeys.lists(), "page", params] as const,
  details: () => [...usersKeys.all, "detail"] as const,
  detail: (id: string) => [...usersKeys.details(), id] as const,
  byEmail: (email: string) => [...usersKeys.all, "by-email", email] as const,
};
