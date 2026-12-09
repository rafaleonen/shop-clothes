import { AggregateRoot } from "@/core/aggregate-root";
import type { Email } from "../value-objects/email.vo";
import type { Phone } from "../value-objects/phone.vo";
import type { PersonName } from "../value-objects/person-name.vo";
import { UserRoleEnum, type UserRole } from "../enums/user.enums";

export interface UserProps {
  name: PersonName;
  email: Email;
  role: UserRole;
  passwordHash: string;
  phone: Phone | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserProps {
  name: PersonName;
  email: Email;
  role?: UserRole;
  passwordHash: string;
  phone: Phone | null;
  now: Date;
}

export class User extends AggregateRoot<UserProps> {
  private constructor(id: string, props: UserProps) {
    super(id, props);
  }

  // Não falha: nome, e-mail e telefone já chegam como value objects válidos.
  static create(id: string, props: CreateUserProps): User {
    return new User(id, {
      name: props.name,
      email: props.email,
      phone: props.phone,
      role: props.role ?? UserRoleEnum.Customer, // cadastro comum é cliente
      passwordHash: props.passwordHash,
      createdAt: props.now,
      updatedAt: props.now,
    });
  }

  static restore(id: string, props: UserProps): User {
    return new User(id, props);
  }

  get name(): PersonName {
    return this.props.name;
  }

  get email(): Email {
    return this.props.email;
  }

  get passwordHash(): string {
    return this.props.passwordHash;
  }

  get role(): UserRole {
    return this.props.role;
  }

  get phone(): Phone | null {
    return this.props.phone;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  changeEmail(newEmail: Email): void {
    this.props.email = newEmail;
  }

  changeName(newName: PersonName): void {
    this.props.name = newName;
  }

  changePhone(newPhone: Phone): void {
    this.props.phone = newPhone;
  }

  changePassword(newPasswordHash: string): void {
    this.props.passwordHash = newPasswordHash;
  }
}
