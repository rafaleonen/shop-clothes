import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "@/main/types";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { makeTestApp } from "@test/helpers/make-test-app";
import { makeAuthenticate } from "./authenticate";

// FakeTokenGenerator: "fake-token:<aud>:<sub>" é válido para aquela audience.
const STORE_TOKEN = "fake-token:store:customer-1";
const ADMIN_TOKEN = "fake-token:admin:user-1";

describe("makeAuthenticate", () => {
  let app: App;

  beforeEach(async () => {
    app = await makeTestApp();
    const tokens = new FakeTokenGenerator();

    // Cada rota devolve o que o hook gravou em request.auth.
    app.get(
      "/store",
      { onRequest: makeAuthenticate(tokens, "store") },
      (request) => request.auth,
    );
    app.get(
      "/admin",
      { onRequest: makeAuthenticate(tokens, "admin") },
      (request) => request.auth,
    );
  });

  afterEach(() => app.close());

  const get = (url: "/store" | "/admin", authorization?: string) =>
    app.inject({
      method: "GET",
      url,
      headers: authorization ? { authorization } : {},
    });

  it.each([
    ["/store", STORE_TOKEN, { sub: "customer-1", aud: "store" }],
    ["/admin", ADMIN_TOKEN, { sub: "user-1", aud: "admin" }],
  ] as const)(
    "%s com token da própria audience: libera e expõe o payload",
    async (url, token, payload) => {
      const response = await get(url, `Bearer ${token}`);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(payload);
    },
  );

  it.each([
    ["/store", "sem header", undefined],
    ["/admin", "sem header", undefined],
    ["/admin", "token da loja no painel", `Bearer ${STORE_TOKEN}`],
    ["/store", "token do painel na loja", `Bearer ${ADMIN_TOKEN}`],
    ["/store", "token inválido", "Bearer qualquer-coisa"],
    ["/store", "outro esquema", `Basic ${STORE_TOKEN}`],
    ["/store", "Bearer sem token", "Bearer"],
  ] as const)("%s, %s → 401", async (url, _, authorization) => {
    const response = await get(url, authorization);

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      code: "UNAUTHORIZED",
      message: "Invalid or missing token",
    });
  });
});
