import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import { onSessionExpired, type Audience } from "../../shared/api";
import { login, logout, signup } from "./sessions.api";
import { sessionsKeys } from "./sessions.keys";
import { sessionQueryOptions } from "./sessions.queries";
import type { LoginInput, SessionUser } from "./sessions.types";

/**
 * Troca de usuário: grava a sessão nova e zera o resto do cache, que pode ter dados do
 * usuário anterior (perfil, carrinho, pedidos). `resetQueries`, e não `removeQueries`:
 * as queries em uso na tela voltam ao estado inicial e buscam de novo; removê-las
 * deixaria a tela presa no carregamento.
 */
function switchUser(
  queryClient: QueryClient,
  audience: Audience,
  user: SessionUser | null,
) {
  queryClient.setQueryData(sessionsKeys.current(audience), user);
  void queryClient.resetQueries({
    predicate: (query) => query.queryKey[0] !== sessionsKeys.all[0],
  });
}

/** Usuário logado na audience (`null` = ninguém); restaura pelo cookie na primeira vez. */
export function useSession(audience: Audience) {
  const queryClient = useQueryClient();

  // Um refresh recusado no meio do uso (sessão expirada ou revogada) desloga na tela.
  useEffect(
    () =>
      onSessionExpired((expired) => {
        if (expired === audience) switchUser(queryClient, audience, null);
      }),
    [audience, queryClient],
  );

  return useQuery(sessionQueryOptions(audience));
}

export function useLogin(audience: Audience) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => login(audience, input),
    onSuccess: (session) => switchUser(queryClient, audience, session.user),
  });
}

export function useSignup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signup,
    onSuccess: (session) => switchUser(queryClient, "store", session.user),
  });
}

export function useLogout(audience: Audience) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => logout(audience),
    // Mesmo se a API falhar o token local já foi limpo: desloga na tela de qualquer jeito.
    onSettled: () => switchUser(queryClient, audience, null),
  });
}
