import {
  apiRequest,
  refreshSession,
  setAccessToken,
  type Audience,
  type Session,
} from "../../shared/api";
import type { LoginInput, SignupInput } from "./sessions.types";

// Login, signup e refresh gravam o refresh token num cookie HttpOnly (a API faz isso);
// aqui só guardamos o access token em memória.

/** Login na loja ou no painel (o painel só aceita ADMIN: os outros recebem 401). */
export async function login(audience: Audience, input: LoginInput) {
  const session = await apiRequest<Session>(`/sessions/${audience}`, {
    method: "POST",
    body: input,
  });
  setAccessToken(audience, session.accessToken);
  return session;
}

/** Cadastro de cliente; já sai logado na loja. Responde 201. */
export async function signup(input: SignupInput) {
  const session = await apiRequest<Session>("/sessions/signup", {
    method: "POST",
    body: input,
  });
  setAccessToken("store", session.accessToken);
  return session;
}

/** Revoga a família do cookie. Sempre 204; o token local é limpo mesmo se a rede falhar. */
export async function logout(audience: Audience) {
  try {
    await apiRequest<void>(`/sessions/${audience}`, { method: "DELETE" });
  } finally {
    setAccessToken(audience, null);
  }
}

/**
 * Restaura a sessão a partir do cookie (ex.: depois de recarregar a página).
 * Sem cookie válido, devolve `null`: ninguém logado nessa audience.
 */
export async function restoreSession(audience: Audience) {
  const session = await refreshSession(audience);
  return session?.user ?? null;
}
