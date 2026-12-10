/**
 * Para onde o token vale: a loja (`store`) ou o painel (`admin`). Cada rota exige uma; um token
 * de uma audience é rejeitado na outra. É a fronteira de autorização: o papel (`role`) do
 * usuário fica no banco e só é conferido ao emitir um token `admin` (login/refresh do painel).
 */
export type TokenAudience = "store" | "admin";

/** Payload do access token. Sem `role`: quem autoriza é a `aud`. */
export interface AccessTokenPayload {
  /** id do usuário. */
  sub: string;
  aud: TokenAudience;
}

export interface TokenGenerator {
  sign(payload: AccessTokenPayload): Promise<string>;
  /** `null` se o token for inválido, estiver expirado ou for de outra audience. */
  verify(token: string, aud: TokenAudience): Promise<AccessTokenPayload | null>;
}
