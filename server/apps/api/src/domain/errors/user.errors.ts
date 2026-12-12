import { DomainError } from "@/core/error";

export class EmailAlreadyInUseError extends DomainError {
  readonly code = "email_already_in_use";
  readonly kind = "conflict" as const;
  constructor(email: string) {
    super(`E-mail já está em uso: ${email}`);
  }
}

export class PasswordsAreDifferentError extends DomainError {
  readonly code = "passwords_are_different";
  readonly kind = "validation" as const;
  constructor() {
    super("A senha e a confirmação são diferentes");
  }
}

export class UserNotFoundError extends DomainError {
  readonly code = "user_not_found";
  readonly kind = "not_found" as const;
  constructor(idOrEmail: string) {
    super(`Usuário não encontrado: ${idOrEmail}`);
  }
}

/**
 * Senha atual errada ao trocar a senha. `validation` (422), não `unauthorized` (401): o usuário
 * está autenticado, e um 401 faria o web tentar o refresh e deslogar à toa.
 */
export class InvalidCurrentPasswordError extends DomainError {
  readonly code = "invalid_current_password";
  readonly kind = "validation" as const;
  constructor() {
    super("A senha atual está incorreta");
  }
}

/**
 * Login recusado. Uma mensagem só para e-mail inexistente, senha errada e cliente tentando
 * entrar no painel: respostas diferentes deixariam descobrir quem tem conta (enumeração).
 */
export class InvalidCredentialsError extends DomainError {
  readonly code = "invalid_credentials";
  readonly kind = "unauthorized" as const;
  constructor() {
    super("E-mail ou senha inválidos");
  }
}
