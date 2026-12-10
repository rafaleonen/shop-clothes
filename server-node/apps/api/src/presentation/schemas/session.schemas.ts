import { z } from "zod";
import { createUserBodySchema, userSchema } from "./user.schemas";

/** Cada audience tem suas rotas e seu cookie: a sessão da loja e a do painel não se misturam. */
export const audienceParamsSchema = z.object({
  audience: z.enum(["store", "admin"]).describe("store: loja; admin: painel"),
});

export const loginBodySchema = z.object({
  email: z.string(),
  password: z.string(),
});

/** Mesmo corpo do cadastro de usuário: o signup é o cadastro + login na loja. */
export const signupBodySchema = createUserBodySchema;

/** O refresh token não aparece aqui: vai só no cookie HttpOnly. */
export const sessionResponseSchema = z.object({
  accessToken: z.string().describe("JWT curto: envie em Authorization: Bearer"),
  user: userSchema,
});

export type AudienceParams = z.infer<typeof audienceParamsSchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type SignupBody = z.infer<typeof signupBodySchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
