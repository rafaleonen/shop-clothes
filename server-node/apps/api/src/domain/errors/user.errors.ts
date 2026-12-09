import { DomainError } from "@/core/error";

export class EmailAlreadyInUseError extends DomainError {
  readonly code = "email_already_in_use";
  readonly kind = "conflict" as const;
  constructor(email: string) {
    super(`E-mail já está em uso: ${email}`);
  }
}
