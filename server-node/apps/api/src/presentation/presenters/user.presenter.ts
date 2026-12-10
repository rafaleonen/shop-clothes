import type { User } from "@/domain/entities/user.entity";
import type { UserResponse } from "@/presentation/schemas/user.schemas";

/** Entidade → JSON da API. Nunca expõe o `passwordHash`. */
export const UserPresenter = {
  toHttp(user: User): UserResponse {
    return {
      id: user.id,
      name: user.name.value,
      email: user.email.value,
      role: user.role,
      phone: user.phone?.value ?? null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  },
};
