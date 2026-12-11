import type { ApiResponse } from "./openapi";
import { ApiError } from "./api-error";
import {
  expireSession,
  getAccessToken,
  setAccessToken,
  type Audience,
} from "./tokens";

export const API_URL = (
  import.meta.env.VITE_API_URL ?? "http://localhost:8080"
).replace(/\/$/, "");

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, QueryValue>;
  /** Objeto vira JSON; `FormData` vai como multipart (o navegador põe o boundary). */
  body?: unknown;
  headers?: Record<string, string>;
  /** Envia `Authorization: Bearer` com o token desta audience e renova no 401. */
  audience?: Audience;
  signal?: AbortSignal;
}

/** Resposta de login, signup e refresh: o access token e o usuário. */
export type Session = ApiResponse<"/sessions/{audience}/refresh", "post">;

function buildUrl(path: string, query?: Record<string, QueryValue>) {
  const url = new URL(API_URL + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Refreshes em andamento: várias requisições com 401 ao mesmo tempo dividem um só. */
const pendingRefresh = new Map<Audience, Promise<Session | null>>();

/**
 * Troca o refresh token do cookie (HttpOnly, `path` em `/sessions/{audience}`) por um
 * novo access token e devolve a sessão. Recusado: devolve `null` e, se havia token,
 * limpa e avisa quem ouve `onSessionExpired`.
 */
export function refreshSession(audience: Audience) {
  let pending = pendingRefresh.get(audience);
  if (!pending) {
    pending = (async () => {
      try {
        const response = await fetch(
          buildUrl(`/sessions/${audience}/refresh`),
          { method: "POST", credentials: "include" },
        );
        if (!response.ok) {
          // Só "expirou" quem tinha sessão: sem token antes (ex.: restaurar ao abrir a
          // página sem cookie), ninguém estava logado e não há o que avisar.
          if (getAccessToken(audience)) expireSession(audience);
          else setAccessToken(audience, null);
          return null;
        }
        const session = (await response.json()) as Session;
        setAccessToken(audience, session.accessToken);
        return session;
      } catch {
        // Rede fora: não dá para saber se a sessão acabou, então não avisa ninguém.
        return null;
      }
    })().finally(() => pendingRefresh.delete(audience));
    pendingRefresh.set(audience, pending);
  }
  return pending;
}

function encodeBody(body: unknown, headers: Headers) {
  if (body === undefined) return undefined;
  if (body instanceof FormData) return body;
  headers.set("Content-Type", "application/json");
  return JSON.stringify(body);
}

async function send(path: string, options: RequestOptions) {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  const body = encodeBody(options.body, headers);
  const token = options.audience && getAccessToken(options.audience);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  return fetch(buildUrl(path, options.query), {
    method: options.method ?? "GET",
    headers,
    body,
    credentials: "include",
    signal: options.signal,
  });
}

/**
 * Chama a API e devolve o JSON da resposta (`undefined` no 204). Com `audience`, um 401
 * dispara um refresh e repete a requisição uma vez. Resposta fora de 2xx vira `ApiError`.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  let response = await send(path, options);

  if (response.status === 401 && options.audience) {
    const session = await refreshSession(options.audience);
    if (session) response = await send(path, options);
  }

  const data = await readJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      (data ?? {}) as ConstructorParameters<typeof ApiError>[1],
    );
  }
  return data as T;
}
