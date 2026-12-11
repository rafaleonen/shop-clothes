import { apiRequest } from "../../shared/api";
import type {
  ChangeMyPasswordInput,
  UpdateMeInput,
  User,
  UsersListParams,
  UsersPage,
} from "./users.types";

// Loja (token `store`): o usuário vem do token, nunca de um id na URL.

export function getMe(signal?: AbortSignal) {
  return apiRequest<User>("/users/me", { audience: "store", signal });
}

export function updateMe(input: UpdateMeInput) {
  return apiRequest<User>("/users/me", {
    method: "PATCH",
    body: input,
    audience: "store",
  });
}

/** Responde 204: não há corpo. */
export function changeMyPassword(input: ChangeMyPasswordInput) {
  return apiRequest<void>("/users/me/password", {
    method: "PATCH",
    body: input,
    audience: "store",
  });
}

// Painel (token `admin`).

export function listUsers(
  params: UsersListParams & { cursor?: string },
  signal?: AbortSignal,
) {
  return apiRequest<UsersPage>("/users", {
    query: params,
    audience: "admin",
    signal,
  });
}

export function getUserById(id: string, signal?: AbortSignal) {
  return apiRequest<User>(`/users/${encodeURIComponent(id)}`, {
    audience: "admin",
    signal,
  });
}

export function getUserByEmail(email: string, signal?: AbortSignal) {
  return apiRequest<User>("/users/by-email", {
    query: { email },
    audience: "admin",
    signal,
  });
}
