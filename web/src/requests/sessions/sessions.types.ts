import type { ApiBody, Audience, Session } from "../../shared/api";

export type { Audience, Session };
export type SessionUser = Session["user"];

export type LoginInput = ApiBody<"/sessions/{audience}", "post">;
/** `phone` opcional (só dígitos; define o tópico do ntfy). */
export type SignupInput = ApiBody<"/sessions/signup", "post">;
