import type { Clock } from "@/application/ports/clock";
import { left, right, type Either } from "@/core/either";
import type { User } from "@/domain/entities/user.entity";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  EmailAlreadyInUseError,
  UserNotFoundError,
} from "@/domain/errors/user.errors";
import type { UserRepository } from "@/domain/repositories/user.repository";
import { Email } from "@/domain/value-objects/email.vo";
import { PersonName } from "@/domain/value-objects/person-name.vo";
import { Phone } from "@/domain/value-objects/phone.vo";

/** Atualização parcial do perfil: campo ausente não muda. Senha tem caso de uso próprio. */
export interface UpdateUserInput {
  userId: string;
  name?: string;
  email?: string;
  /** null remove o telefone. */
  phone?: string | null;
}

export type UpdateUserError =
  | UserNotFoundError
  | InvalidValueError
  | EmailAlreadyInUseError;

export class UpdateUser {
  constructor(
    private readonly users: UserRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: UpdateUserInput): Promise<Either<UpdateUserError, User>> {
    const user = await this.users.findById(input.userId);
    if (!user) return left(new UserNotFoundError(input.userId));

    const now = this.clock.now();

    if (input.name !== undefined) {
      const name = PersonName.of(input.name);
      if (name.isLeft()) return left(name.value);
      user.changeName(name.value, now);
    }

    if (input.email !== undefined) {
      const email = Email.create(input.email);
      if (email.isLeft()) return left(email.value);

      const owner = await this.users.findByEmail(email.value);
      if (owner && owner.id !== user.id) {
        return left(new EmailAlreadyInUseError(email.value.value));
      }
      user.changeEmail(email.value, now);
    }

    if (input.phone !== undefined) {
      if (input.phone === null) {
        user.changePhone(null, now);
      } else {
        const phone = Phone.create(input.phone);
        if (phone.isLeft()) return left(phone.value);
        user.changePhone(phone.value, now);
      }
    }

    const updated = await this.users.update(user);
    if (updated.isLeft()) return left(updated.value);

    return right(user);
  }
}
