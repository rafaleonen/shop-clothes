/**
 * Access tokens em memória, um por audience (`store` = loja, `admin` = painel).
 * Ficam fora do `localStorage` de propósito: somem ao recarregar a página e são
 * renovados pelo refresh token, que está num cookie HttpOnly (ver `http.ts`).
 */
export type Audience = "store" | "admin";

const accessTokens: Record<Audience, string | null> = {
  store: null,
  admin: null,
};

export function getAccessToken(audience: Audience) {
  return accessTokens[audience];
}

export function setAccessToken(audience: Audience, token: string | null) {
  accessTokens[audience] = token;
}

type SessionExpiredListener = (audience: Audience) => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

/**
 * Avisa quando um refresh é recusado (sessão expirada, revogada ou usuário rebaixado).
 * Devolve a função que cancela a inscrição.
 */
export function onSessionExpired(listener: SessionExpiredListener) {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

export function expireSession(audience: Audience) {
  setAccessToken(audience, null);
  for (const listener of sessionExpiredListeners) listener(audience);
}
