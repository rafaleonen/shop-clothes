import type { RefreshTokenRepository } from "@/domain/repositories/refresh-token.repository";
import type { DB } from "../client";
import type { RefreshToken } from "@/domain/entities/refresh-token.entity";
import { refreshTokens } from "../drizzle/schema";
import { and, eq, isNull } from "drizzle-orm";
import { RefreshTokenMapper } from "../mappers/refresh-token.mapper";

export class DrizzleRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly db: DB) {}

  async findByHash(tokenHash: string): Promise<RefreshToken | null> {
    const [row] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);

    return row ? RefreshTokenMapper.toDomain(row) : null;
  }

  async create(token: RefreshToken): Promise<void> {
    await this.db
      .insert(refreshTokens)
      .values(RefreshTokenMapper.toPersistence(token));
  }

  async revoke(token: RefreshToken): Promise<void> {
    // `isNull`: revogar de novo não sobrescreve a data da primeira revogação (igual à entidade).
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: revokedAtOf(token) })
      .where(
        and(eq(refreshTokens.id, token.id), isNull(refreshTokens.revokedAt)),
      );
  }

  async rotate(current: RefreshToken, next: RefreshToken): Promise<boolean> {
    const revokedAt = revokedAtOf(current);

    return this.db.transaction(async (tx) => {
      // Update condicional: só um refresh concorrente com o mesmo token consegue revogá-lo.
      const revoked = await tx
        .update(refreshTokens)
        .set({ revokedAt })
        .where(
          and(
            eq(refreshTokens.id, current.id),
            isNull(refreshTokens.revokedAt),
          ),
        )
        .returning({ id: refreshTokens.id });

      if (revoked.length === 0) return false;

      await tx
        .insert(refreshTokens)
        .values(RefreshTokenMapper.toPersistence(next));

      return true;
    });
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: now.toISOString() })
      .where(
        and(
          eq(refreshTokens.familyId, familyId),
          isNull(refreshTokens.revokedAt),
        ),
      );
  }
}

/** Quem revoga é a entidade (`revoke`/`rotate`); chegar aqui sem revokedAt é bug do chamador. */
function revokedAtOf(token: RefreshToken): string {
  if (token.revokedAt === null) {
    throw new RangeError(
      `Refresh token ${token.id} não foi revogado pela entidade antes de ser gravado`,
    );
  }
  return token.revokedAt.toISOString();
}
