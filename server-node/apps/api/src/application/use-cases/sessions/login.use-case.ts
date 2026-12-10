import type { Hasher } from "@/application/ports/hasher";
import type { TokenAudience } from "@/application/ports/token-generator";
import { left, right, type Either } from "@/core/either";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { InvalidCredentialsError } from "@/domain/errors/user.errors";
import type { UserRepository } from "@/domain/repositories/user.repository";
import { Email } from "@/domain/value-objects/email.vo";
import type { Session, SessionIssuer } from "./session-issuer";

export interface LoginInput {
  email: string;
  password: string;
  /** Onde a sessão vale: a loja ou o painel. */
  audience: TokenAudience;
}

/**
 * Login com e-mail e senha.
 *
 * - A audience `admin` só sai para quem tem papel ADMIN no banco: é aqui (e no refresh) que o
 *   `role` é lido. Depois, as rotas confiam só na `aud` do token.
 * - Toda recusa é o mesmo InvalidCredentialsError, e o caminho do "e-mail não existe" também
 *   gasta o tempo de um argon2 (`simulateCompare`): nem a resposta nem o tempo dizem quem tem conta.
 */
export class Login {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: Hasher,
    private readonly sessions: SessionIssuer,
  ) {}

  async execute(input: LoginInput): Promise<Either<InvalidCredentialsError, Session>> {
    const email = Email.create(input.email);
    const user = email.isRight() ? await this.users.findByEmail(email.value) : null;

    if (!user) {
      await this.hasher.simulateCompare();
      return left(new InvalidCredentialsError());
    }

    const matches = await this.hasher.compare(input.password, user.passwordHash);
    if (!matches) return left(new InvalidCredentialsError());

    // Depois da senha: conferir o papel antes daria um atalho de tempo para saber quem é admin.
    if (input.audience === "admin" && user.role !== UserRoleEnum.Admin) {
      return left(new InvalidCredentialsError());
    }

    return right(await this.sessions.issue(user, input.audience));
  }
}
