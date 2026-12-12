import { left, right, type Either } from "@/core/either";
import type {
  CreateUser,
  CreateUserError,
  CreateUserInput,
} from "@/application/use-cases/user/create-user.use-case";
import type { Session, SessionIssuer } from "./session-issuer";

export type SignupInput = CreateUserInput;
export type SignupError = CreateUserError;

/**
 * Cadastro de cliente já logado na loja: cria o usuário (CUSTOMER, regras do CreateUser) e abre
 * uma sessão `store`, para o web não precisar de um login logo em seguida.
 *
 * Não é atômico: se gravar o refresh token falhar depois do usuário criado, a conta existe e o
 * cliente só precisa fazer login. Melhor que repetir as regras do CreateUser numa UnitOfWork.
 */
export class Signup {
  constructor(
    private readonly createUser: CreateUser,
    private readonly sessions: SessionIssuer,
  ) {}

  async execute(input: SignupInput): Promise<Either<SignupError, Session>> {
    const created = await this.createUser.execute(input);
    if (created.isLeft()) return left(created.value);

    return right(await this.sessions.issue(created.value, "store"));
  }
}
