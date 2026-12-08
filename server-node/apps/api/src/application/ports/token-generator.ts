import type { UserRole } from "@/domain/enums/user.enums";

export type TokenAudience = "store";

export interface AccessTokenPayload {
  /** id do usuário. */
  sub: string;
  aud: TokenAudience;
  /**
   * Papel do usuário (CUSTOMER | ADMIN), lido para autorizar rotas sem ir ao banco.
   * Vale até o token expirar: mudar o papel de alguém só tem efeito no próximo
   * refresh. Por isso o access token tem vida curta.
   */
  role: UserRole;
}

export interface TokenGenerator {
  sign(payload: AccessTokenPayload): Promise<string>;
  verify(token: string, aud: TokenAudience): Promise<AccessTokenPayload | null>;
}
