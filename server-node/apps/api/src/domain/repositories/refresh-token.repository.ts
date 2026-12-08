import type { RefreshToken } from "@/domain/entities/refresh-token.entity";

export interface RefreshTokenRepository {
  findByTokenHash(tokenHash: string): Promise<RefreshToken | null>;
  /** Insere um token novo. */
  create(token: RefreshToken): Promise<void>;
  /** Atualiza um token existente (ex.: revokedAt depois de uma rotação ou logout). */
  update(token: RefreshToken): Promise<void>;
  /** Revoga todos os tokens ativos da família (detecção de reuso, "sair de todos os dispositivos"). */
  revokeFamily(familyId: string, now: Date): Promise<void>;
}
