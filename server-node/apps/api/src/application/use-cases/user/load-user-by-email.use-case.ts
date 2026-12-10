import { left, right, type Either } from "@/core/either";
import type { User } from "@/domain/entities/user.entity";
import { UserNotFoundError } from "@/domain/errors/user.errors";
import type { UserRepository } from "@/domain/repositories/user.repository";
import { Email } from "@/domain/value-objects/email.vo";

export interface LoadUserByEmailInput {
  email: string;
}

/**
 * Busca pelo e-mail (ex.: o admin procurando um cliente). O login não usa este caso de uso:
 * ele precisa tratar "não existe" e "senha errada" do mesmo jeito (Hasher.simulateCompare).
 */
export class LoadUserByEmail {
  constructor(private readonly users: UserRepository) {}

  async execute(input: LoadUserByEmailInput): Promise<Either<UserNotFoundError, User>> {
    // O VO normaliza (trim, minúsculas) igual ao que está gravado. Um e-mail malformado
    // simplesmente não existe: 404, não 422 (mesma regra da busca de categoria por slug).
    const email = Email.create(input.email);
    if (email.isLeft()) return left(new UserNotFoundError(input.email));

    const user = await this.users.findByEmail(email.value);
    if (!user) return left(new UserNotFoundError(email.value.value));

    return right(user);
  }
}
