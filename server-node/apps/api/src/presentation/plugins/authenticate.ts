import type { FastifyRequest } from "fastify";
import type {
  AccessTokenPayload,
  TokenAudience,
  TokenGenerator,
} from "@/application/ports/token-generator";
import { UnauthorizedError } from "../errors/http-error";

declare module "fastify" {
  interface FastifyRequest {
    auth?: AccessTokenPayload;
  }
}

/**
 * Hook `onRequest` que exige um access token da audience `aud`.
 *
 * Tipado como função simples (e não `onRequestAsyncHookHandler`) para servir em qualquer
 * instância: o tipo do Fastify carrega logger e type provider padrão, incompatíveis com o `App`
 * (pino + Zod).
 */
export type AuthenticateHook = (request: FastifyRequest) => Promise<void>;

/**
 * Lê `Authorization: Bearer <token>`, verifica na audience pedida e grava o payload em
 * `request.auth`. Sem token, inválido, expirado ou de outra audience → 401.
 */
export function makeAuthenticate(
  tokens: TokenGenerator,
  aud: TokenAudience,
): AuthenticateHook {
  return async (request) => {
    const [scheme, token] = request.headers.authorization?.split(" ") ?? [];
    const payload =
      scheme === "Bearer" && token ? await tokens.verify(token, aud) : null;

    if (!payload) {
      throw new UnauthorizedError();
    }

    request.auth = payload;
  };
}

/**
 * O payload gravado pelo hook, já sem `undefined`. Use nas rotas com `onRequest: authenticate...`;
 * numa rota sem o hook, responde 401 em vez de seguir sem usuário.
 */
export function requireAuth(request: FastifyRequest): AccessTokenPayload {
  if (!request.auth) throw new UnauthorizedError();
  return request.auth;
}
