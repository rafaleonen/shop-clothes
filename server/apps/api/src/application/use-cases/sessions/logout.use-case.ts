import type { Clock } from "@/application/ports/clock";
import type { RefreshTokenGenerator } from "@/application/ports/refresh-token-generator";
import type { RefreshTokenRepository } from "@/domain/repositories/refresh-token.repository";

export interface LogoutInput {
  /** O refresh token do cookie (texto puro; o banco guarda o hash). Ausente: nada a revogar. */
  refreshToken?: string;
}

/**
 * Encerra a sessão: revoga a **família** do refresh token, não só ele. A família é este login
 * (todas as rotações dele); se uma cópia roubada já tiver sido rotacionada, cai junto.
 *
 * Sempre termina bem (idempotente): cookie ausente, token desconhecido ou já revogado não são
 * erro. O web limpa o cookie de qualquer jeito. O access token continua válido até expirar
 * (é curto e não é consultado no banco).
 */
export class Logout {
  constructor(
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly refreshTokenGenerator: RefreshTokenGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(input: LogoutInput): Promise<void> {
    if (!input.refreshToken) return;

    const token = await this.refreshTokens.findByHash(
      this.refreshTokenGenerator.hash(input.refreshToken),
    );
    if (!token) return;

    await this.refreshTokens.revokeFamily(token.familyId, this.clock.now());
  }
}
