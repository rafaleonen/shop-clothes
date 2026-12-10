import { z } from "zod";
import { cursorQuerySchema, nameCursorSchema } from "./pagination.schemas";
import { UserRoleEnum } from "@/domain/enums/user.enums";

/**
 * Formato e regras dos valores (e-mail, telefone, tamanho da senha) são dos VOs: erro 422 com
 * `field`. Aqui só a forma da requisição (400).
 */
export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: z.enum(UserRoleEnum),
  /** Só dígitos (DDD + número). */
  phone: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const userIdParamsSchema = z.object({ id: z.uuid() });

export const listUsersQuerySchema = cursorQuerySchema(nameCursorSchema).extend({
  role: z.enum(UserRoleEnum).optional().describe("Padrão: CUSTOMER."),
});

export const userByEmailQuerySchema = z.object({ email: z.string() });

export const createUserBodySchema = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
  passwordConfirm: z.string(),
  phone: z.string().optional(),
});

export const updateUserBodySchema = z.object({
  name: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().nullable().optional().describe("null remove o telefone."),
});

export const changePasswordBodySchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string(),
  newPasswordConfirm: z.string(),
});

export type UserResponse = z.infer<typeof userSchema>;
export type UserIdParams = z.infer<typeof userIdParamsSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UserByEmailQuery = z.infer<typeof userByEmailQuerySchema>;
export type CreateUserBody = z.infer<typeof createUserBodySchema>;
export type UpdateUserBody = z.infer<typeof updateUserBodySchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
