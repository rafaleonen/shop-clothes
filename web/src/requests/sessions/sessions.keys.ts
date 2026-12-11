import type { Audience } from "../../shared/api";

/** Chaves de cache das sessões: o usuário logado em cada audience (ou `null`). */
export const sessionsKeys = {
  all: ["sessions"] as const,
  current: (audience: Audience) => [...sessionsKeys.all, audience] as const,
};
