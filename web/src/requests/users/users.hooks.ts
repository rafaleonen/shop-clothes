import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { changeMyPassword, updateMe } from "./users.api";
import { usersKeys } from "./users.keys";
import {
  meQueryOptions,
  userByEmailQueryOptions,
  userQueryOptions,
  usersInfiniteQueryOptions,
  usersPageQueryOptions,
} from "./users.queries";
import type { UsersListParams, UsersPageParams } from "./users.types";

export function useMe() {
  return useQuery(meQueryOptions());
}

export function useUsers(params: UsersListParams = {}) {
  return useInfiniteQuery(usersInfiniteQueryOptions(params));
}

/** Uma página por vez, pelo `cursor` (ver `usersPageQueryOptions`). */
export function useUsersPage(params: UsersPageParams = {}) {
  return useQuery(usersPageQueryOptions(params));
}

export function useUser(id: string) {
  return useQuery(userQueryOptions(id));
}

export function useUserByEmail(email: string) {
  return useQuery(userByEmailQueryOptions(email));
}

/** Atualiza nome, e-mail e/ou telefone (`phone: null` remove). */
export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateMe,
    onSuccess: async (user) => {
      queryClient.setQueryData(usersKeys.me(), user);
      // O mesmo usuário pode estar no cache do painel (lista, detalhe, busca por e-mail).
      await queryClient.invalidateQueries({
        queryKey: usersKeys.all,
        predicate: (query) => query.queryKey[1] !== "me",
      });
    },
  });
}

export function useChangeMyPassword() {
  return useMutation({ mutationFn: changeMyPassword });
}
