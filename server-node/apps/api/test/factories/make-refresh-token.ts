import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import {
  RefreshToken,
  type RefreshTokenProps,
} from "@/domain/entities/refresh-token.entity";

/** Refresh token já existente (via restore). Padrão: ativo, da loja, criado em 01/01/2026 10h, expira em 7 dias. */
export function makeRefreshToken(
  override: Partial<RefreshTokenProps> = {},
  id = "refresh-token-1",
): RefreshToken {
  return RefreshToken.restore(id, {
    userId: "user-1",
    tokenHash: "hash-1",
    familyId: "family-1",
    audience: AudienceEnum.Store,
    createdAt: new Date("2026-01-01T10:00:00Z"),
    expiresAt: new Date("2026-01-08T10:00:00Z"),
    revokedAt: null,
    ...override,
  });
}
