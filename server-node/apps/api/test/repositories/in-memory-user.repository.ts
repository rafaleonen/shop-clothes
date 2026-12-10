import {
  paginateAfter,
  type CursorPage,
  type CursorPageRequest,
} from "@/core/pagination";
import { left, right, type Either } from "@/core/either";
import { User } from "@/domain/entities/user.entity";
import type { UserRole } from "@/domain/enums/user.enums";
import { EmailAlreadyInUseError } from "@/domain/errors/user.errors";
import type {
  UserCursor,
  UserRepository,
} from "@/domain/repositories/user.repository";
import type { Email } from "@/domain/value-objects/email.vo";

/**
 * UserRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias**: alterar a entidade sem chamar update não muda o "banco";
 * - e-mail único (constraint users_email_key) → EmailAlreadyInUseError;
 * - find filtra pelo papel e ordena por nome;
 * - update não altera createdAt.
 */
export class InMemoryUserRepository implements UserRepository {
  private readonly rows = new Map<string, User>();

  constructor(users: User[] = []) {
    for (const u of users) this.rows.set(u.id, clone(u));
  }

  /** Cópias de tudo o que está gravado, para asserções. */
  get items(): User[] {
    return [...this.rows.values()].map((u) => clone(u));
  }

  find(
    role: UserRole,
    page: CursorPageRequest<UserCursor>,
  ): Promise<CursorPage<User, UserCursor>> {
    const keyOf = (u: User): UserCursor => ({ name: u.name.value, id: u.id });
    const compare = (a: UserCursor, b: UserCursor) =>
      a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    const matching = [...this.rows.values()]
      .filter((u) => u.role === role)
      .sort((a, b) => compare(keyOf(a), keyOf(b)))
      .map((row) => clone(row));
    return Promise.resolve(paginateAfter(matching, page, keyOf, compare));
  }

  findById(id: string): Promise<User | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row ? clone(row) : null);
  }

  findByEmail(email: Email): Promise<User | null> {
    const row = [...this.rows.values()].find((u) => u.email.equals(email));
    return Promise.resolve(row ? clone(row) : null);
  }

  create(user: User): Promise<Either<EmailAlreadyInUseError, void>> {
    if (this.rows.has(user.id)) {
      throw new Error(`Usuário ${user.id} já existe (PK duplicada)`);
    }
    return Promise.resolve(this.write(user, user.createdAt));
  }

  update(user: User): Promise<Either<EmailAlreadyInUseError, void>> {
    const current = this.rows.get(user.id);
    // Como um UPDATE ... WHERE id: sem a linha, não faz nada.
    if (!current) return Promise.resolve(right(undefined));
    return Promise.resolve(this.write(user, current.createdAt));
  }

  private write(
    user: User,
    createdAt: Date,
  ): Either<EmailAlreadyInUseError, void> {
    const emailTaken = [...this.rows.values()].some(
      (u) => u.id !== user.id && u.email.equals(user.email),
    );
    if (emailTaken) return left(new EmailAlreadyInUseError(user.email.value));

    this.rows.set(user.id, clone(user, createdAt));
    return right(undefined);
  }
}

function clone(user: User, createdAt = user.createdAt): User {
  return User.restore(user.id, {
    name: user.name,
    email: user.email,
    role: user.role,
    passwordHash: user.passwordHash,
    phone: user.phone,
    createdAt,
    updatedAt: user.updatedAt,
  });
}
