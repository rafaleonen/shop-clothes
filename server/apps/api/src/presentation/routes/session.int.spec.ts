import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import type { App } from "@/main/types";
import { makeUser } from "@test/factories/make-user";
import { makeTestApp } from "@test/helpers/make-test-app";
import { email } from "@test/helpers/value-objects";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";

const MARIA = "00000000-0000-4000-8000-000000000001"; // CUSTOMER
const CARLOS = "00000000-0000-4000-8000-000000000002"; // ADMIN

// FakeHasher: hash("senha123") = "hashed:senha123". FakeRefreshTokenGenerator: "refresh-1", "refresh-2"...
const MARIA_LOGIN = { email: "maria@example.com", password: "senha123" };
const CARLOS_LOGIN = { email: "carlos@example.com", password: "senha123" };
const SEVEN_DAYS = 60 * 60 * 24 * 7; // REFRESH_TOKEN_TTL_SECONDS padrão

describe("rotas de sessão", () => {
  let app: App;
  let refreshTokens: InMemoryRefreshTokenRepository;

  beforeEach(async () => {
    refreshTokens = new InMemoryRefreshTokenRepository();
    const users = new InMemoryUserRepository([
      makeUser({ passwordHash: "hashed:senha123" }, MARIA),
      makeUser(
        { email: email("carlos@example.com"), role: UserRoleEnum.Admin, passwordHash: "hashed:senha123" },
        CARLOS,
      ),
    ]);
    app = await makeTestApp({ repositories: { users, refreshTokens } });
  });

  afterEach(() => app.close());

  const login = (audience: string, payload: object) =>
    app.inject({ method: "POST", url: `/sessions/${audience}`, payload });

  const withCookie = (name: string, value: string) => ({ cookies: { [name]: value } });

  describe("POST /sessions/:audience (login)", () => {
    it("loja: access token no corpo, refresh token só no cookie HttpOnly da loja", async () => {
      const res = await login("store", MARIA_LOGIN);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        accessToken: `fake-token:store:${MARIA}`,
        user: { id: MARIA, email: "maria@example.com" },
      });
      expect(res.json()).not.toHaveProperty("refreshToken");
      expect(res.cookies).toEqual([
        expect.objectContaining({
          name: "store_refresh_token",
          value: "refresh-1",
          path: "/sessions/store",
          httpOnly: true,
          sameSite: "Strict",
          maxAge: SEVEN_DAYS,
        }),
      ]);
    });

    it("painel com ADMIN: cookie do painel", async () => {
      const res = await login("admin", CARLOS_LOGIN);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ accessToken: `fake-token:admin:${CARLOS}` });
      expect(res.cookies[0]).toMatchObject({ name: "admin_refresh_token", path: "/sessions/admin" });
    });

    it.each([
      ["senha errada", "store", { ...MARIA_LOGIN, password: "errada" }],
      ["cliente no painel", "admin", MARIA_LOGIN],
    ])("%s → 401 sem cookie", async (_, audience, payload) => {
      const res = await login(audience, payload);

      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ code: "invalid_credentials" });
      expect(res.cookies).toEqual([]);
    });

    it("audience desconhecida → 400", async () => {
      const res = await login("outra", MARIA_LOGIN);

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ location: "params", issues: [{ field: "audience" }] });
    });
  });

  describe("POST /sessions/signup", () => {
    it("cria o cliente e já abre a sessão da loja → 201", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/sessions/signup",
        payload: { name: "Ana Costa", email: "ana@example.com", password: "senha123", passwordConfirm: "senha123" },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ user: { email: "ana@example.com", role: "CUSTOMER" } });
      expect(res.cookies[0]).toMatchObject({ name: "store_refresh_token", path: "/sessions/store" });
    });

    it("e-mail em uso → 409", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/sessions/signup",
        payload: { name: "Outra", email: "maria@example.com", password: "senha123", passwordConfirm: "senha123" },
      });

      expect(res.statusCode).toBe(409);
      expect(res.cookies).toEqual([]);
    });
  });

  describe("refresh e logout", () => {
    it("ciclo completo: login → refresh (rotaciona) → logout (revoga) → refresh recusado", async () => {
      await login("store", MARIA_LOGIN); // cookie "refresh-1"

      const refreshed = await app.inject({
        method: "POST",
        url: "/sessions/store/refresh",
        ...withCookie("store_refresh_token", "refresh-1"),
      });
      expect(refreshed.statusCode).toBe(200);
      expect(refreshed.json()).toMatchObject({ accessToken: `fake-token:store:${MARIA}` });
      expect(refreshed.cookies[0]).toMatchObject({ name: "store_refresh_token", value: "refresh-2" });

      const logout = await app.inject({
        method: "DELETE",
        url: "/sessions/store",
        ...withCookie("store_refresh_token", "refresh-2"),
      });
      expect(logout.statusCode).toBe(204);
      // clearCookie: mesmo nome e path, valor vazio e expirado
      expect(logout.cookies[0]).toMatchObject({ name: "store_refresh_token", value: "", path: "/sessions/store" });
      expect(refreshTokens.items.every((t) => t.isRevoked)).toBe(true);

      const again = await app.inject({
        method: "POST",
        url: "/sessions/store/refresh",
        ...withCookie("store_refresh_token", "refresh-2"),
      });
      expect(again.statusCode).toBe(401);
    });

    it("reusar um refresh token já rotacionado → 401 e derruba a sessão inteira", async () => {
      await login("store", MARIA_LOGIN);
      await app.inject({
        method: "POST",
        url: "/sessions/store/refresh",
        ...withCookie("store_refresh_token", "refresh-1"),
      }); // agora vale o "refresh-2"

      const reused = await app.inject({
        method: "POST",
        url: "/sessions/store/refresh",
        ...withCookie("store_refresh_token", "refresh-1"),
      });

      expect(reused.statusCode).toBe(401);
      expect(reused.json()).toMatchObject({ code: "refresh_token_reused" });
      expect(reused.cookies[0]).toMatchObject({ name: "store_refresh_token", value: "" });
      expect(refreshTokens.items.every((t) => t.isRevoked)).toBe(true); // o "refresh-2" caiu junto
    });

    it("cookie da loja não renova o painel", async () => {
      await login("store", MARIA_LOGIN);

      const res = await app.inject({
        method: "POST",
        url: "/sessions/admin/refresh",
        ...withCookie("admin_refresh_token", "refresh-1"),
      });

      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ code: "invalid_refresh_token" });
    });

    it.each([
      ["POST", "/sessions/store/refresh", 401],
      ["DELETE", "/sessions/store", 204],
    ] as const)("%s %s sem cookie → %i", async (method, url, status) => {
      const res = await app.inject({ method, url });

      expect(res.statusCode).toBe(status);
    });
  });
});
