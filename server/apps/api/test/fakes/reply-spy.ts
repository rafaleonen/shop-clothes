import type { FastifyReply } from "fastify";

/**
 * Reply mínimo para testar controllers sem subir o Fastify: guarda o status, o corpo e os
 * cookies do que o controller enviou. Só o que os controllers usam: `status`, `send`,
 * `header`, `setCookie` e `clearCookie` (do @fastify/cookie, chamados pelo HttpOnlyCookie).
 */
export class ReplySpy {
  statusCode = 200;
  body: unknown = undefined;
  /** Headers gravados, por nome. */
  readonly headers: Record<string, string> = {};
  /** Cookies gravados, por nome (o valor e as opções). */
  readonly cookies = new Map<string, { value: string; options: Record<string, unknown> }>();
  /** Nomes dos cookies apagados. */
  readonly clearedCookies: string[] = [];

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  send(payload?: unknown): this {
    this.body = payload;
    return this;
  }

  header(name: string, value: string): this {
    this.headers[name.toLowerCase()] = value;
    return this;
  }

  setCookie(name: string, value: string, options: Record<string, unknown> = {}): this {
    this.cookies.set(name, { value, options });
    return this;
  }

  clearCookie(name: string): this {
    this.clearedCookies.push(name);
    this.cookies.delete(name);
    return this;
  }

  /** O spy com o tipo que o controller espera. */
  get reply(): FastifyReply {
    return this as unknown as FastifyReply;
  }
}
