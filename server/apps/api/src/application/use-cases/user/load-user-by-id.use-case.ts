import { left, right, type Either } from "@/core/either";
import type { User } from "@/domain/entities/user.entity";
import { UserNotFoundError } from "@/domain/errors/user.errors";
import type { UserRepository } from "@/domain/repositories/user.repository";

export interface LoadUserByIdInput {
  userId: string;
}

/** Ex.: o perfil do usuário logado (`userId` = `sub` do access token). */
export class LoadUserById {
  constructor(private readonly users: UserRepository) {}

  async execute(input: LoadUserByIdInput): Promise<Either<UserNotFoundError, User>> {
    const user = await this.users.findById(input.userId);
    if (!user) return left(new UserNotFoundError(input.userId));

    return right(user);
  }
}
