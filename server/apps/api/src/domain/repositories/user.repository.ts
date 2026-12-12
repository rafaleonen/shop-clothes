import type { Either } from "@/core/either";
import type { CursorPage, CursorPageRequest } from "@/core/pagination";
import type { User } from "@/domain/entities/user.entity";
import type { UserRole } from "@/domain/enums/user.enums";
import type { EmailAlreadyInUseError } from "@/domain/errors/user.errors";
import type { Email } from "@/domain/value-objects/email.vo";

/** Chave de ordenação da listagem: o cursor da próxima página. */
export interface UserCursor {
  name: string;
  id: string;
}

export interface UserRepository {
  /** Uma página dos usuários de um papel, ordenados por nome (`name, id`: o id desempata). */
  find(
    role: UserRole,
    page: CursorPageRequest<UserCursor>,
  ): Promise<CursorPage<User, UserCursor>>;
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
