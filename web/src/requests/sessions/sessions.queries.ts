import { queryOptions } from "@tanstack/react-query";
import type { Audience } from "../../shared/api";
import { restoreSession } from "./sessions.api";
import { sessionsKeys } from "./sessions.keys";

/**
 * Usuário logado na audience, ou `null`. Busca uma vez (refresh pelo cookie) e depois só
 * muda por login, signup, logout ou sessão expirada: nunca fica velho sozinho.
 */
export function sessionQueryOptions(audience: Audience) {
  return queryOptions({
    queryKey: sessionsKeys.current(audience),
    queryFn: () => restoreSession(audience),
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
}
