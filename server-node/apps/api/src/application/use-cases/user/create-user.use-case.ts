import type { Clock } from "@/application/ports/clock";
import type { Hasher } from "@/application/ports/hasher";
import type { IdGenerator } from "@/application/ports/id-generator";
import { combine, left, right, type Either } from "@/core/either";
import { User } from "@/domain/entities/user.entity";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  EmailAlreadyInUseError,
  PasswordsAreDifferentError,
} from "@/domain/errors/user.errors";
import type { UserRepository } from "@/domain/repositories/user.repository";
import { Email } from "@/domain/value-objects/email.vo";
import { Password } from "@/domain/value-objects/password.vo";
import { PersonName } from "@/domain/value-objects/person-name.vo";
import { Phone } from "@/domain/value-objects/phone.vo";

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  passwordConfirm: string;
  /** Opcional; só dígitos depois de normalizado. Define o tópico do ntfy. */
  phone?: string;
}

export type CreateUserError =
  | InvalidValueError
  | PasswordsAreDifferentError
  | EmailAlreadyInUseError;

/** Cadastro de cliente: sempre nasce CUSTOMER (admin só pelo seed). */
export class CreateUser {
  constructor(
    private readonly users: UserRepository,
    private readonly idGenerator: IdGenerator,
    private readonly hasher: Hasher,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateUserInput): Promise<Either<CreateUserError, User>> {
    // Telefone é opcional: ausente vira right(null). Tipado à mão para o combine inferir o left.
    const optionalPhone: Either<InvalidValueError, Phone | null> =
      input.phone === undefined ? right(null) : Phone.create(input.phone);
    const props = combine({
      name: PersonName.of(input.name),
      email: Email.create(input.email),
      password: Password.of(input.password),
      phone: optionalPhone,
    });
    if (props.isLeft()) return left(props.value);
    const { name, email, password, phone } = props.value;

    if (input.password !== input.passwordConfirm) {
      return left(new PasswordsAreDifferentError());
    }

    // Checagem antecipada (evita o hash à toa); a concorrente é barrada pelo unique no create.
    if (await this.users.findByEmail(email)) {
      return left(new EmailAlreadyInUseError(email.value));
    }

    const user = User.create(this.idGenerator.generate(), {
      name,
      email,
      phone,
      passwordHash: await this.hasher.hash(password.value),
      now: this.clock.now(),
    });

    const created = await this.users.create(user);
    if (created.isLeft()) return left(created.value);

    return right(user);
  }
}
