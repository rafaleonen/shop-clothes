import { User, type UserProps } from "@/domain/entities/user.entity";
import { UserRoleEnum, type UserRole } from "@/domain/enums/user.enums";
import { Email } from "@/domain/value-objects/email.vo";
import { PersonName } from "@/domain/value-objects/person-name.vo";
import { Phone } from "@/domain/value-objects/phone.vo";
import type { users } from "../drizzle/schema";

/** Sem o vetor de busca (`userColumns`): o mapper não precisa dele. */
type UserRow = Omit<typeof users.$inferSelect, "nameSearch">;
type NewUserRow = typeof users.$inferInsert;

/**
 * ENUM `user_role` do Postgres → enum do domínio. Um Record (e não um cast) faz o
 * type-check falhar se alguém adicionar um valor na migration e esquecer do domínio.
 */
const ROLE_FROM_ROW: Record<UserRow["role"], UserRole> = {
  CUSTOMER: UserRoleEnum.Customer,
  ADMIN: UserRoleEnum.Admin,
};

export const UserMapper = {
  toDomain(row: UserRow): User {
    const props: UserProps = {
      name: PersonName.restore(row.name),
      email: Email.restore(row.email),
      role: ROLE_FROM_ROW[row.role],
      passwordHash: row.passwordHash,
      phone: row.phone === null ? null : Phone.restore(row.phone),
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };

    return User.restore(row.id, props);
  },

  toPersistence(user: User): NewUserRow {
    return {
      id: user.id,
      name: user.name.value,
      email: user.email.value,
      role: user.role,
      passwordHash: user.passwordHash,
      phone: user.phone?.value ?? null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  },
};
