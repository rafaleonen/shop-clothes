/**
 * Onde uma sessão vale: a loja ou o painel. Mesmos valores do ENUM `token_audience` do Postgres
 * (contracts/db/migrations/0007_add_audience_to_refresh_tokens.sql).
 *
 * O `aud` do JWT usa minúsculas ("store" | "admin", `TokenAudience` em application/ports); a
 * conversão fica em `application/use-cases/sessions/audience.ts`.
 */
export enum AudienceEnum {
  Store = "STORE",
  Admin = "ADMIN",
}
export type Audience = (typeof AudienceEnum)[keyof typeof AudienceEnum];
