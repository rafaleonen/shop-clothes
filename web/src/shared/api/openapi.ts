/**
 * Atalhos de tipo sobre o `schema.d.ts`, gerado do `server/contracts/openapi.yaml` pelo
 * `pnpm api:types`. Nunca edite o `schema.d.ts` à mão: regenere quando o contrato mudar.
 */
import type { paths } from "./schema";

export type ApiPath = keyof paths;
export type ApiMethod = "get" | "post" | "put" | "patch" | "delete";

type Operation<P extends ApiPath, M extends ApiMethod> = NonNullable<
  paths[P][M]
>;

/** Corpo JSON da resposta `S` (padrão 200) de `M P`. */
export type ApiResponse<
  P extends ApiPath,
  M extends ApiMethod,
  S extends number = 200,
> = Operation<P, M> extends { responses: infer R }
  ? S extends keyof R
    ? R[S] extends { content: { "application/json": infer T } }
      ? T
      : never
    : never
  : never;

/** Corpo JSON da requisição de `M P`. */
export type ApiBody<P extends ApiPath, M extends ApiMethod> =
  Operation<P, M> extends {
    requestBody?: { content: { "application/json": infer T } };
  }
    ? T
    : never;

/** Query string de `M P`. */
export type ApiQuery<P extends ApiPath, M extends ApiMethod> =
  Operation<P, M> extends { parameters: { query?: infer Q } }
    ? NonNullable<Q>
    : never;
