import {
  RefreshToken,
  type RefreshTokenProps,
} from "@/domain/entities/refresh-token.entity";
import {
  AudienceEnum,
  type Audience,
} from "@/domain/enums/refresh-token.enums";
import type { refreshTokens } from "../drizzle/schema";

type RefreshTokenRow = typeof refreshTokens.$inferSelect;
type NewRefreshTokenRow = typeof refreshTokens.$inferInsert;

/** ENUM `token_audience` → enum do domínio (Record: o type-check acusa valor novo esquecido). */
const AUDIENCE_FROM_ROW: Record<RefreshTokenRow["audience"], Audience> = {
  STORE: AudienceEnum.Store,
  ADMIN: AudienceEnum.Admin,
};

export const RefreshTokenMapper = {
  toDomain(row: RefreshTokenRow): RefreshToken {
    const props: RefreshTokenProps = {
      familyId: row.familyId,
      audience: AUDIENCE_FROM_ROW[row.audience],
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
      audience: refreshToken.audience,
      tokenHash: refreshToken.tokenHash,
      userId: refreshToken.userId,
    };
  },
};
