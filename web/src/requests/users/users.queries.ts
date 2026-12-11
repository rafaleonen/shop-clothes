import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { getMe, getUserByEmail, getUserById, listUsers } from "./users.api";
import { usersKeys } from "./users.keys";
import type { UsersListParams } from "./users.types";

/** Perfil do usuário logado na loja. */
export function meQueryOptions() {
  return queryOptions({
    queryKey: usersKeys.me(),
    queryFn: ({ signal }) => getMe(signal),
  });
}

/** Listagem do painel, paginada por cursor (`nextCursor: null` = última página). */
export function usersInfiniteQueryOptions(params: UsersListParams = {}) {
  return infiniteQueryOptions({
    queryKey: usersKeys.list(params),
    queryFn: ({ pageParam, signal }) =>
      listUsers({ ...params, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function userQueryOptions(id: string) {
  return queryOptions({
    queryKey: usersKeys.detail(id),
    queryFn: ({ signal }) => getUserById(id, signal),
    enabled: id !== "",
  });
}

/** Só busca com um e-mail preenchido. */
export function userByEmailQueryOptions(email: string) {
  const normalized = email.trim().toLowerCase();
  return queryOptions({
    queryKey: usersKeys.byEmail(normalized),
    queryFn: ({ signal }) => getUserByEmail(normalized, signal),
    enabled: normalized !== "",
  });
}
