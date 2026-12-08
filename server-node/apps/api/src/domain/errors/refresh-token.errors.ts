import { DomainError } from "@/core/error";

export class RefreshTokenExpiredError extends DomainError {
  readonly code = "refresh_token_expired";
  readonly kind = "unauthorized" as const;
  constructor() {
    super("Sessão expirada: faça login novamente");
  }
}

/**
 * Um token já revogado foi usado de novo: sinal de roubo.
 * Quem recebe este erro deve revogar a família inteira (familyId).
 */
export class RefreshTokenReusedError extends DomainError {
  readonly code = "refresh_token_reused";
  readonly kind = "unauthorized" as const;
  constructor(readonly familyId: string) {
    super("Sessão inválida: faça login novamente");
  }
}
