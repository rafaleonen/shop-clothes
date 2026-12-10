import type { FastifyReply, FastifyRequest } from "fastify";

interface Options {
  name: string;
  path: string;
  maxAgeSeconds: number;
  secure: boolean;
}

export class HttpOnlyCookie {
  constructor(private readonly options: Options) {}

  /** Aceita o request ou só os cookies dele (o que o controller recebe). */
  read(request: Pick<FastifyRequest, "cookies">): string | undefined {
    return request.cookies[this.options.name];
  }

  set(reply: FastifyReply, token: string) {
    reply.setCookie(this.options.name, token, {
      httpOnly: true,
      secure: this.options.secure,
      sameSite: "strict",
      path: this.options.path,
      maxAge: this.options.maxAgeSeconds,
    });
  }

  clear(reply: FastifyReply) {
    reply.clearCookie(this.options.name, { path: this.options.path });
  }
}
