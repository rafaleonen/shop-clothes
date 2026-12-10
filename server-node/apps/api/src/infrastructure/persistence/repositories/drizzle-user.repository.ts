import type { UserRepository } from "@/domain/repositories/user.repository";
import type { DB } from "../client";
import type { User } from "@/domain/entities/user.entity";
import type { UserRole } from "@/domain/enums/user.enums";
import type { Email } from "@/domain/value-objects/email.vo";
import { left, right, type Either } from "@/core/either";
import { EmailAlreadyInUseError } from "@/domain/errors/user.errors";
import { users } from "../drizzle/schema";
import { UserMapper } from "../mappers/user.mapper";
import { getUniqueViolationConstraint } from "../helpers/constraint-violation";
import { asc, eq } from "drizzle-orm";

/** Nome da constraint em contracts/db/migrations/0001_create_users_table.sql. */
const EMAIL_UNIQUE_CONSTRAINT = "users_email_key";

export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly db: DB) {}

  async find(role: UserRole): Promise<User[]> {
    const rows = await this.db
      .select()
      .from(users)
      .where(eq(users.role, role))
      .orderBy(asc(users.name));

    return rows.map((row) => UserMapper.toDomain(row));
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return row ? UserMapper.toDomain(row) : null;
  }

  async findByEmail(email: Email): Promise<User | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email.value))
      .limit(1);

    return row ? UserMapper.toDomain(row) : null;
  }

  async create(user: User): Promise<Either<EmailAlreadyInUseError, void>> {
    return this.write(user, async () => {
      await this.db.insert(users).values(UserMapper.toPersistence(user));
    });
  }

  async update(user: User): Promise<Either<EmailAlreadyInUseError, void>> {
    // id fica no WHERE; createdAt não muda depois do cadastro.
    const {
      id,
      createdAt: _createdAt,
      ...changes
    } = UserMapper.toPersistence(user);

    return this.write(user, async () => {
      await this.db.update(users).set(changes).where(eq(users.id, id));
    });
  }

  /**
   * Executa a escrita e traduz o unique do e-mail em erro de domínio; qualquer outro erro sobe.
   * Dentro de uma transação, o Postgres já abortou a transação: o caso de uso deve desfazê-la.
   */
  private async write(
    user: User,
    query: () => Promise<void>,
  ): Promise<Either<EmailAlreadyInUseError, void>> {
    try {
      await query();
      return right(undefined);
    } catch (error) {
      if (getUniqueViolationConstraint(error) === EMAIL_UNIQUE_CONSTRAINT) {
        return left(new EmailAlreadyInUseError(user.email.value));
      }
      throw error;
    }
  }
}
