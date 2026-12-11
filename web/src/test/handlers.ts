import { http, HttpResponse } from "msw";
import type { Audience } from "../shared/api";
import { makeSession } from "./fixtures";
import { api } from "./server";

/** Restauração da sessão ao abrir a página: sem cookie (deslogado) ou com cookie válido. */
function sessionHandlers(audience: Audience) {
  return {
    loggedOut: () =>
      http.post(api(`/sessions/${audience}/refresh`), () =>
        HttpResponse.json({ code: "INVALID_REFRESH_TOKEN", message: "Sessão expirada" }, { status: 401 }),
      ),
    loggedIn: (user: Parameters<typeof makeSession>[0] = {}, accessToken = "token-1") =>
      http.post(api(`/sessions/${audience}/refresh`), () =>
        HttpResponse.json(makeSession(user, accessToken)),
      ),
  };
}

export const storeSession = sessionHandlers("store");
export const adminSession = sessionHandlers("admin");
