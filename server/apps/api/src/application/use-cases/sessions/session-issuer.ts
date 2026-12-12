import type { Clock } from "@/application/ports/clock";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { RefreshTokenGenerator } from "@/application/ports/refresh-token-generator";
import type {
  TokenAudience,
  TokenGenerator,
} from "@/application/ports/token-generator";
import { RefreshToken } from "@/domain/entities/refresh-token.entity";
import type { User } from "@/domain/entities/user.entity";
import type { RefreshTokenRepository } from "@/domain/repositories/refresh-token.repository";
import { toDomainAudience } from "./audience";

/** O que o cliente recebe ao abrir uma sessão. */
export interface Session {
  user: User;
  /** JWT curto, vai no header `Authorization: Bearer`. */
  accessToken: string;
  /** Opaco; vai no cookie HttpOnly. O banco guarda só o hash. */
  refreshToken: string;
  /** Para o `maxAge` do cookie. */
  refreshTokenExpiresAt: Date;
}

/**
 * Abre uma sessão para um usuário já autenticado: grava um refresh token novo (família nova,
 * um por login, com a audience) e assina o access token da mesma audience.
 *
 * Não é um caso de uso (não decide quem pode entrar): é a parte comum de login e signup.
 * Fica em `application` porque orquestra portas, e não em `domain` (não tem regra de negócio).
 */
export class SessionIssuer {
  constructor(
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly refreshTokenGenerator: RefreshTokenGenerator,
    private readonly tokens: TokenGenerator,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
    /** Vida do refresh token (config). O access token tem a sua, no TokenGenerator. */
    private readonly refreshTokenTtlMs: number,
  ) {}

  async issue(user: User, aud: TokenAudience): Promise<Session> {
    const { token, hash } = this.refreshTokenGenerator.generate();

    const refreshToken = RefreshToken.create(this.idGenerator.generate(), {
      userId: user.id,
      tokenHash: hash,
      familyId: this.idGenerator.generate(),
      audience: toDomainAudience(aud),
      now: this.clock.now(),
      ttlMs: this.refreshTokenTtlMs,
    });
    await this.refreshTokens.create(refreshToken);

    return {
      user,
      accessToken: await this.tokens.sign({ sub: user.id, aud }),
      refreshToken: token,
      refreshTokenExpiresAt: refreshToken.expiresAt,
    };
  }
}
