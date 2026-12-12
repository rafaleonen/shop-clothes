import { User, type UserProps } from "@/domain/entities/user.entity";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { email, personName, phone } from "@test/helpers/value-objects";

/**
 * Usuário já existente (via restore: sem eventos). Sobrescreva só o que o teste precisa.
 * Para testar a criação em si, use User.create direto.
 */
export function makeUser(
  override: Partial<UserProps> = {},
  id = "user-1",
): User {
  const now = new Date("2026-01-01T10:00:00Z");
  return User.restore(id, {
    name: personName("Maria Silva"),
    email: email("maria@example.com"),
    role: UserRoleEnum.Customer,
    passwordHash: "hashed-password",
    phone: phone("11987654321"),
    createdAt: now,
    updatedAt: now,
    ...override,
  });
}
