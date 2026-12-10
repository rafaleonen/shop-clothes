import type { Clock } from "@/application/ports/clock";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { RefreshTokenGenerator } from "@/application/ports/refresh-token-generator";
import type {
  TokenAudience,
  TokenGenerator,
} from "@/application/ports/token-generator";
import { left, right, type Either } from "@/core/either";
import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import {
  InvalidRefreshTokenError,
  RefreshTokenReusedError,
  type RefreshTokenExpiredError,
} from "@/domain/errors/refresh-token.errors";
import type { RefreshTokenRepository } from "@/domain/repositories/refresh-token.repository";
import type { UserRepository } from "@/domain/repositories/user.repository";
import { toTokenAudience } from "./audience";
import type { Session } from "./session-issuer";

export interface RefreshSessionInput {
  /** O refresh token do cookie (texto puro). */
  refreshToken?: string;
  /**
   * A audience da rota (cada uma tem seu cookie). Um token de outra audience é recusado:
   * o cookie da loja não renova a sessão do painel.
   */
  audience: TokenAudience;
}

export type RefreshSessionError =
  | InvalidRefreshTokenError
  | RefreshTokenExpiredError
  | RefreshTokenReusedError;

/**
 * Renova a sessão: troca o refresh token por um novo (rotação, mesma família) e emite um access
 * token novo da audience gravada.
 *
 * - **Reuso** (token já revogado, ou outro refresh concorrente o usou primeiro): sinal de roubo.
 *   Revoga a família inteira; o dono legítimo e o atacante precisam fazer login de novo.
 * - **Papel**: um token ADMIN só renova se o usuário ainda for ADMIN no banco. É aqui que
 *   rebaixar alguém passa a valer (o access token antigo morre sozinho, em minutos).
 *
 * Efeito colateral conhecido: dois refreshes simultâneos do mesmo cliente (duas abas) parecem
 * reuso e derrubam a sessão. Uma janela de tolerância resolveria; fica para depois.
 */
export class RefreshSession {
  constructor(
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly users: UserRepository,
    private readonly refreshTokenGenerator: RefreshTokenGenerator,
    private readonly tokens: TokenGenerator,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
    private readonly refreshTokenTtlMs: number,
  ) {}

  async execute(
    input: RefreshSessionInput,
  ): Promise<Either<RefreshSessionError, Session>> {
    if (!input.refreshToken) return left(new InvalidRefreshTokenError());

    const current = await this.refreshTokens.findByHash(
      this.refreshTokenGenerator.hash(input.refreshToken),
    );
    if (!current || toTokenAudience(current.audience) !== input.audience) {
      return left(new InvalidRefreshTokenError());
    }

    const now = this.clock.now();
    const user = await this.users.findById(current.userId);
    const stillAllowed =
      user !== null &&
      (current.audience !== AudienceEnum.Admin || user.role === UserRoleEnum.Admin);
    if (!stillAllowed) {
      await this.refreshTokens.revokeFamily(current.familyId, now);
      return left(new InvalidRefreshTokenError());
    }

    const { token, hash } = this.refreshTokenGenerator.generate();
    const rotated = current.rotate({
      newId: this.idGenerator.generate(),
      newTokenHash: hash,
      now,
      ttlMs: this.refreshTokenTtlMs,
    });
    if (rotated.isLeft()) {
      if (rotated.value instanceof RefreshTokenReusedError) {
        await this.refreshTokens.revokeFamily(current.familyId, now);
      }
      return left(rotated.value);
    }
    const next = rotated.value;

    // false: outro refresh revogou este token entre a leitura e a escrita. Também é reuso.
    if (!(await this.refreshTokens.rotate(current, next))) {
      await this.refreshTokens.revokeFamily(current.familyId, now);
      return left(new RefreshTokenReusedError(current.familyId));
    }

    return right({
      user,
      accessToken: await this.tokens.sign({ sub: user.id, aud: input.audience }),
      refreshToken: token,
      refreshTokenExpiresAt: next.expiresAt,
    });
  }
}
