import type { Either } from "@/core/either";
import type { User } from "@/domain/entities/user.entity";
import type { UserRole } from "@/domain/enums/user.enums";
import type { EmailAlreadyInUseError } from "@/domain/errors/user.errors";
import type { Email } from "@/domain/value-objects/email.vo";

export interface UserRepository {
  /** Usuários de um papel, ordenados por nome. */
  find(role: UserRole): Promise<User[]>;
  findById(id: string): Promise<User | null>;
  /** Recebe o VO (já normalizado em minúsculas), igual ao que está gravado. Usado no login. */
  findByEmail(email: Email): Promise<User | null>;
  /**
   * Insere um usuário novo. O caso de uso confere o e-mail antes (findByEmail), mas duas
   * requisições concorrentes podem passar pela checagem: o unique do banco decide, e o
   * perdedor recebe EmailAlreadyInUseError.
   */
  create(user: User): Promise<Either<EmailAlreadyInUseError, void>>;
  /** Atualiza um usuário existente (mesma regra de e-mail do create, ex.: changeEmail). */
  update(user: User): Promise<Either<EmailAlreadyInUseError, void>>;
}
