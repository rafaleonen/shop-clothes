import {
  DEFAULT_PAGE_SIZE,
  type CursorPage,
} from "@/core/pagination";
import type { User } from "@/domain/entities/user.entity";
import { UserRoleEnum, type UserRole } from "@/domain/enums/user.enums";
import type {
  UserCursor,
  UserRepository,
} from "@/domain/repositories/user.repository";

export interface LoadUsersInput {
  /** Padrão: CUSTOMER (os clientes da loja). */
  role?: UserRole;
  /** Chave do último item da página anterior (`nextCursor`); ausente = primeira página. */
  cursor?: UserCursor;
  /** Padrão: 10. */
  pageSize?: number;
}

/** Uma página dos usuários de um papel, ordenados por nome. */
export class LoadUsers {
  constructor(private readonly users: UserRepository) {}

  async execute({
    role = UserRoleEnum.Customer,
    cursor,
    pageSize = DEFAULT_PAGE_SIZE,
  }: LoadUsersInput = {}): Promise<CursorPage<User, UserCursor>> {
    return this.users.find(role, { pageSize, ...(cursor !== undefined && { after: cursor }) });
  }
}
