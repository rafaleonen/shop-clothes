import type { FastifyReply } from "fastify";
import type { ChangeUserPassword } from "@/application/use-cases/user/change-user-password.use-case";
import type { LoadUserByEmail } from "@/application/use-cases/user/load-user-by-email.use-case";
import type { LoadUserById } from "@/application/use-cases/user/load-user-by-id.use-case";
import type { LoadUsers } from "@/application/use-cases/user/load-users.use-case";
import type { UpdateUser } from "@/application/use-cases/user/update-user.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { presentPage } from "@/presentation/presenters/page.presenter";
import { UserPresenter } from "@/presentation/presenters/user.presenter";
import type {
  ChangePasswordBody,
  ListUsersQuery,
  UpdateUserBody,
  UserByEmailQuery,
} from "@/presentation/schemas/user.schemas";

export interface UserUseCases {
  list: LoadUsers;
  findById: LoadUserById;
  findByEmail: LoadUserByEmail;
  update: UpdateUser;
  changePassword: ChangeUserPassword;
}

/**
 * Traduz HTTP ↔ caso de uso. Recebe os dados já validados pelo schema da rota e, nas rotas do
 * próprio usuário, o `userId` do token (`sub`): nunca do body, para ninguém editar outra conta.
 */
export class UserController {
  constructor(private readonly useCases: UserUseCases) {}

  async list({ role, cursor, pageSize }: ListUsersQuery) {
    const users = await this.useCases.list.execute({
      pageSize,
      ...(cursor !== undefined && { cursor }),
      ...(role !== undefined && { role }),
    });
    return presentPage(users, pageSize, (user) => UserPresenter.toHttp(user));
  }

  async findById(userId: string, reply: FastifyReply) {
    const result = await this.useCases.findById.execute({ userId });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return UserPresenter.toHttp(result.value);
  }

  async findByEmail({ email }: UserByEmailQuery, reply: FastifyReply) {
    const result = await this.useCases.findByEmail.execute({ email });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return UserPresenter.toHttp(result.value);
  }

  async update(userId: string, body: UpdateUserBody, reply: FastifyReply) {
    const { name, email, phone } = body;
    const result = await this.useCases.update.execute({
      userId,
      ...(name !== undefined && { name }),
      ...(email !== undefined && { email }),
      ...(phone !== undefined && { phone }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return UserPresenter.toHttp(result.value);
  }

  async changePassword(
    userId: string,
    body: ChangePasswordBody,
    reply: FastifyReply,
  ) {
    const result = await this.useCases.changePassword.execute({
      userId,
      ...body,
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return reply.status(204).send();
  }
}
