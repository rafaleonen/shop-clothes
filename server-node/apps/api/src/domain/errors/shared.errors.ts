import { DomainError } from "@/core/error";

export class InvalidValueError extends DomainError {
  readonly code = "invalid_value";
  readonly kind = "validation" as const;

  constructor(
    readonly field: string,
    reason: string,
  ) {
    super(`${field} inválido: ${reason}`);
  }
}
