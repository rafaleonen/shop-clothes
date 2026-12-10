import type { User } from "@/domain/entities/user.entity";
import { UserRoleEnum, type UserRole } from "@/domain/enums/user.enums";
import type { UserRepository } from "@/domain/repositories/user.repository";

export interface LoadUsersInput {
  /** Padrão: CUSTOMER (os clientes da loja). */
  role?: UserRole;
}

/** Usuários de um papel, ordenados por nome. */
export class LoadUsers {
  constructor(private readonly users: UserRepository) {}

  async execute({ role = UserRoleEnum.Customer }: LoadUsersInput = {}): Promise<User[]> {
    return this.users.find(role);
  }
}
