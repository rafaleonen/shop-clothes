import type { Clock } from "@/application/ports/clock";
import type { Hasher } from "@/application/ports/hasher";
import { left, right, type Either } from "@/core/either";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  InvalidCurrentPasswordError,
  PasswordsAreDifferentError,
  UserNotFoundError,
} from "@/domain/errors/user.errors";
import type { UserRepository } from "@/domain/repositories/user.repository";
import { Password } from "@/domain/value-objects/password.vo";

export interface ChangeUserPasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
  newPasswordConfirm: string;
}

export type ChangeUserPasswordError =
  | UserNotFoundError
  | InvalidValueError
  | PasswordsAreDifferentError
  | InvalidCurrentPasswordError;

/**
 * Troca a senha do próprio usuário, exigindo a atual (um token roubado não basta para
 * sequestrar a conta).
 *
 * Pendente: revogar os refresh tokens das outras sessões depois da troca.
 */
export class ChangeUserPassword {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: Hasher,
    private readonly clock: Clock,
  ) {}

  async execute(
    input: ChangeUserPasswordInput,
  ): Promise<Either<ChangeUserPasswordError, void>> {
    // Valida a entrada antes de qualquer hash: o argon2 é caro de propósito.
    const newPassword = Password.of(input.newPassword);
    if (newPassword.isLeft()) return left(newPassword.value);

    if (input.newPassword !== input.newPasswordConfirm) {
      return left(new PasswordsAreDifferentError());
    }

    const user = await this.users.findById(input.userId);
    if (!user) return left(new UserNotFoundError(input.userId));

    const matches = await this.hasher.compare(input.currentPassword, user.passwordHash);
    if (!matches) return left(new InvalidCurrentPasswordError());

    user.changePassword(await this.hasher.hash(newPassword.value.value), this.clock.now());

    // Só o e-mail pode conflitar no update, e ele não mudou: um left aqui seria bug.
    const updated = await this.users.update(user);
    if (updated.isLeft()) {
      throw new Error("Conflito de e-mail ao trocar só a senha", { cause: updated.value });
    }

    return right(undefined);
  }
}
