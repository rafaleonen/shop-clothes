import { RefreshToken } from "@/domain/entities/refresh-token.entity";
import type { RefreshTokenRepository } from "@/domain/repositories/refresh-token.repository";

/**
 * RefreshTokenRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias**: é o que permite ao rotate detectar reuso. A entidade
 *   `current` já chega revogada por `current.rotate(...)`; o que decide é o estado gravado;
 * - revoke/rotate/revokeFamily não sobrescrevem a data de quem já estava revogado;
 * - revoke/rotate com token sem revokedAt é bug do chamador → RangeError.
 */
export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  private readonly rows = new Map<string, RefreshToken>();

  constructor(tokens: RefreshToken[] = []) {
    for (const t of tokens) this.rows.set(t.id, clone(t));
  }

  /** Cópias de tudo o que está gravado, para asserções. */
  get items(): RefreshToken[] {
    return [...this.rows.values()].map((t) => clone(t));
  }

  findByHash(tokenHash: string): Promise<RefreshToken | null> {
    const row = [...this.rows.values()].find((t) => t.tokenHash === tokenHash);
    return Promise.resolve(row ? clone(row) : null);
  }

  create(token: RefreshToken): Promise<void> {
    this.insert(token);
    return Promise.resolve();
  }

  revoke(token: RefreshToken): Promise<void> {
    const revokedAt = revokedAtOf(token);
    const row = this.rows.get(token.id);
    if (row && !row.isRevoked) this.rows.set(row.id, clone(row, revokedAt));
    return Promise.resolve();
  }

  rotate(current: RefreshToken, next: RefreshToken): Promise<boolean> {
    const revokedAt = revokedAtOf(current);
    const row = this.rows.get(current.id);
    // Igual ao UPDATE ... WHERE revoked_at IS NULL: outro refresh chegou antes.
    if (!row || row.isRevoked) return Promise.resolve(false);

    this.rows.set(row.id, clone(row, revokedAt));
    this.insert(next);
    return Promise.resolve(true);
  }

  revokeFamily(familyId: string, now: Date): Promise<void> {
    for (const row of this.rows.values()) {
      if (row.familyId === familyId && !row.isRevoked) {
        this.rows.set(row.id, clone(row, now));
      }
    }
    return Promise.resolve();
  }

  /** Mesmas uniques do banco: PK e refresh_tokens_token_hash_key. */
  private insert(token: RefreshToken): void {
    if (this.rows.has(token.id)) {
      throw new Error(`Refresh token ${token.id} já existe (PK duplicada)`);
    }
    if ([...this.rows.values()].some((t) => t.tokenHash === token.tokenHash)) {
      throw new Error(`token_hash duplicado: ${token.tokenHash}`);
    }
    this.rows.set(token.id, clone(token));
  }
}

function revokedAtOf(token: RefreshToken): Date {
  if (token.revokedAt === null) {
    throw new RangeError(
      `Refresh token ${token.id} não foi revogado pela entidade antes de ser gravado`,
    );
  }
  return token.revokedAt;
}

function clone(
  token: RefreshToken,
  revokedAt: Date | null = token.revokedAt,
): RefreshToken {
  return RefreshToken.restore(token.id, {
    userId: token.userId,
    tokenHash: token.tokenHash,
    familyId: token.familyId,
    audience: token.audience,
    createdAt: token.createdAt,
    expiresAt: token.expiresAt,
    revokedAt,
  });
}
