import type { FastifyReply, FastifyRequest } from "fastify";
import type { TokenAudience } from "@/application/ports/token-generator";
import type { Login } from "@/application/use-cases/sessions/login.use-case";
import type { Logout } from "@/application/use-cases/sessions/logout.use-case";
import type { RefreshSession } from "@/application/use-cases/sessions/refresh-session.use-case";
import type { Session } from "@/application/use-cases/sessions/session-issuer";
import type { Signup } from "@/application/use-cases/sessions/signup.use-case";
import type { HttpOnlyCookie } from "@/presentation/cookie/http-only-cookie";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { UserPresenter } from "@/presentation/presenters/user.presenter";
import type {
  LoginBody,
  SessionResponse,
  SignupBody,
} from "@/presentation/schemas/session.schemas";

export interface SessionUseCases {
  login: Login;
  signup: Signup;
  refresh: RefreshSession;
  logout: Logout;
}

/** Só os cookies do request: é tudo o que refresh e logout leem. */
type CookieSource = Pick<FastifyRequest, "cookies">;

/**
 * Sessões: o access token vai no corpo da resposta; o refresh token, só no cookie HttpOnly da
 * audience (o JavaScript do web nunca o vê). Um cookie por audience, cada um com `path` na
 * própria rota (`/sessions/store`, `/sessions/admin`): o navegador só o envia para refresh e logout.
 */
export class SessionController {
  constructor(
    private readonly useCases: SessionUseCases,
    private readonly cookies: Record<TokenAudience, HttpOnlyCookie>,
  ) {}

  async login(audience: TokenAudience, body: LoginBody, reply: FastifyReply) {
    const result = await this.useCases.login.execute({ ...body, audience });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return this.open(audience, result.value, reply);
  }

  async signup(body: SignupBody, reply: FastifyReply) {
    const { phone, ...rest } = body;
    const result = await this.useCases.signup.execute({
      ...rest,
      ...(phone !== undefined && { phone }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    reply.status(201);
    return this.open("store", result.value, reply);
  }

  async refresh(audience: TokenAudience, request: CookieSource, reply: FastifyReply) {
    const cookie = this.cookies[audience];
    const result = await this.useCases.refresh.execute({
      audience,
      ...this.refreshTokenFrom(cookie, request),
    });
    if (result.isLeft()) {
      cookie.clear(reply); // cookie morto não deve ser reenviado a cada tentativa
      return handleDomainError(result.value, reply);
    }

    return this.open(audience, result.value, reply);
  }

  async logout(audience: TokenAudience, request: CookieSource, reply: FastifyReply) {
    const cookie = this.cookies[audience];
    await this.useCases.logout.execute(this.refreshTokenFrom(cookie, request));
    cookie.clear(reply);

    return reply.status(204).send();
  }

  /** Grava o refresh token no cookie e devolve o corpo da sessão. */
  private open(audience: TokenAudience, session: Session, reply: FastifyReply): SessionResponse {
    this.cookies[audience].set(reply, session.refreshToken);
    return {
      accessToken: session.accessToken,
      user: UserPresenter.toHttp(session.user),
    };
  }

  /** `{ refreshToken }` só se o cookie existir (exactOptionalPropertyTypes). */
  private refreshTokenFrom(cookie: HttpOnlyCookie, request: CookieSource) {
    const refreshToken = cookie.read(request);
    return refreshToken === undefined ? {} : { refreshToken };
  }
}
