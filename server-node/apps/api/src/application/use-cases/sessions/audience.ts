import type { TokenAudience } from "@/application/ports/token-generator";
import { AudienceEnum, type Audience } from "@/domain/enums/refresh-token.enums";

/**
 * O `aud` do JWT ("store" | "admin") ↔ a audience gravada no refresh token (STORE | ADMIN,
 * mesmo valor do ENUM do Postgres). Records: um valor novo esquecido falha no type-check.
 */
const TO_DOMAIN: Record<TokenAudience, Audience> = {
  store: AudienceEnum.Store,
  admin: AudienceEnum.Admin,
};

const TO_TOKEN: Record<Audience, TokenAudience> = {
  [AudienceEnum.Store]: "store",
  [AudienceEnum.Admin]: "admin",
};

export const toDomainAudience = (aud: TokenAudience): Audience => TO_DOMAIN[aud];

export const toTokenAudience = (audience: Audience): TokenAudience => TO_TOKEN[audience];
