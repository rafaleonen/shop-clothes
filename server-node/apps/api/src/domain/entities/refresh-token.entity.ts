import { AggregateRoot } from "@/core/aggregate-root";
import { left, right, type Either } from "@/core/either";
import type { Audience } from "@/domain/enums/refresh-token.enums";
import {
  RefreshTokenExpiredError,
  RefreshTokenReusedError,
} from "@/domain/errors/refresh-token.errors";

export interface RefreshTokenProps {
  userId: string;
  tokenHash: string; // só o hash é guardado; o token em si vai para o cliente
  familyId: string; // todos os tokens gerados a partir do mesmo login
  audience: Audience; // loja ou painel: define o access token emitido no refresh
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface CreateRefreshTokenProps {
  userId: string;
  tokenHash: string;
  familyId: string;
  audience: Audience;
  now: Date;
  ttlMs: number; // vem da config (validada no boot)
}

export interface RotateRefreshTokenProps {
  newId: string;
  newTokenHash: string;
  now: Date;
  ttlMs: number;
}

type RotateError = RefreshTokenReusedError | RefreshTokenExpiredError;

export class RefreshToken extends AggregateRoot<RefreshTokenProps> {
  private constructor(id: string, props: RefreshTokenProps) {
    super(id, props);
  }

  /** Novo token. ttlMs inválido é config errada (bug), não entrada do usuário: lança RangeError. */
  static create(id: string, props: CreateRefreshTokenProps): RefreshToken {
    if (!Number.isSafeInteger(props.ttlMs) || props.ttlMs <= 0) {
      throw new RangeError(`ttlMs inválido: ${props.ttlMs}`);
    }
    return new RefreshToken(id, {
      userId: props.userId,
      tokenHash: props.tokenHash,
      familyId: props.familyId,
      audience: props.audience,
      createdAt: props.now,
      expiresAt: new Date(props.now.getTime() + props.ttlMs),
      revokedAt: null,
    });
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(id: string, props: RefreshTokenProps): RefreshToken {
    return new RefreshToken(id, props);
  }

  get userId(): string {
    return this.props.userId;
  }

  get tokenHash(): string {
    return this.props.tokenHash;
  }

  get familyId(): string {
    return this.props.familyId;
  }

  get audience(): Audience {
    return this.props.audience;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get expiresAt(): Date {
    return this.props.expiresAt;
  }

  get revokedAt(): Date | null {
    return this.props.revokedAt;
  }

  get isRevoked(): boolean {
    return this.props.revokedAt !== null;
  }

  isExpired(now: Date): boolean {
    return now.getTime() >= this.props.expiresAt.getTime();
  }

  isActive(now: Date): boolean {
    return !this.isRevoked && !this.isExpired(now);
  }

  /** Idempotente: revogar de novo mantém a data da primeira revogação (logout, revogação da família). */
  revoke(now: Date): void {
    this.props.revokedAt ??= now;
  }

  /**
   * Troca este token por um novo, na mesma família e audience (rotação a cada refresh).
   * - Já revogado → RefreshTokenReusedError: alguém reusou um token antigo; revogue a família.
   * - Expirado → RefreshTokenExpiredError.
   * Em caso de erro, este token não muda.
   */
  rotate(props: RotateRefreshTokenProps): Either<RotateError, RefreshToken> {
    if (this.isRevoked) {
      return left(new RefreshTokenReusedError(this.props.familyId));
    }
    if (this.isExpired(props.now)) {
      return left(new RefreshTokenExpiredError());
    }

    this.revoke(props.now);
    return right(
      RefreshToken.create(props.newId, {
        userId: this.props.userId,
        tokenHash: props.newTokenHash,
        familyId: this.props.familyId,
        audience: this.props.audience,
        now: props.now,
        ttlMs: props.ttlMs,
      }),
    );
  }
}
