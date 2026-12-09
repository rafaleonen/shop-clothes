import type { RefreshToken } from "@/domain/entities/refresh-token.entity";

export interface RefreshTokenRepository {
  findByHash(tokenHash: string): Promise<RefreshToken | null>;
  /** Insere um token novo (login). */
  create(token: RefreshToken): Promise<void>;
  /**
   * Grava a revogação de um token já revogado pela entidade (`token.revoke(now)`), como no logout.
   * Se o token já estava revogado no banco, mantém a data da primeira revogação.
   */
  revoke(token: RefreshToken): Promise<void>;
  /**
   * Grava uma rotação feita por `current.rotate(...)`, numa transação: revoga `current` e insere `next`.
   * Retorna `false` se `current` já tinha sido revogado no banco (outro refresh concorrente usou o
   * mesmo token): é reuso, e o caso de uso deve revogar a família.
   */
  rotate(current: RefreshToken, next: RefreshToken): Promise<boolean>;
  /** Revoga todos os tokens ativos da família (detecção de reuso, "sair de todos os dispositivos"). */
  revokeFamily(familyId: string, now: Date): Promise<void>;
}
