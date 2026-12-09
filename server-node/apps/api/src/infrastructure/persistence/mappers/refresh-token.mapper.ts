import {
  RefreshToken,
  type RefreshTokenProps,
} from "@/domain/entities/refresh-token.entity";
import type { refreshTokens } from "../drizzle/schema";

type RefreshTokenRow = typeof refreshTokens.$inferSelect;
type NewRefreshTokenRow = typeof refreshTokens.$inferInsert;

export const RefreshTokenMapper = {
  toDomain(row: RefreshTokenRow): RefreshToken {
    const props: RefreshTokenProps = {
      familyId: row.familyId,
      createdAt: new Date(row.createdAt),
      tokenHash: row.tokenHash,
      userId: row.userId,
      expiresAt: new Date(row.expiresAt),
      revokedAt: row.revokedAt === null ? null : new Date(row.revokedAt),
    };

    return RefreshToken.restore(row.id, props);
  },

  toPersistence(refreshToken: RefreshToken): NewRefreshTokenRow {
    return {
      id: refreshToken.id,
      createdAt: refreshToken.createdAt.toISOString(),
      expiresAt: refreshToken.expiresAt.toISOString(),
      revokedAt: refreshToken.revokedAt?.toISOString() ?? null,
      familyId: refreshToken.familyId,
      tokenHash: refreshToken.tokenHash,
      userId: refreshToken.userId,
    };
  },
};
