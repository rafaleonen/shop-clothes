import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import type { App } from "@/main/types";
import { makeUser } from "@test/factories/make-user";
import { makeTestApp } from "@test/helpers/make-test-app";
import { email, personName } from "@test/helpers/value-objects";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";

const MARIA = "00000000-0000-4000-8000-000000000001";
const JOAO = "00000000-0000-4000-8000-000000000002";
const CARLOS = "00000000-0000-4000-8000-000000000003";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

// FakeTokenGenerator: "fake-token:<aud>:<sub>". FakeHasher: hash("x") = "hashed:x".
const auth = (aud: "store" | "admin", sub: string) => ({
  authorization: `Bearer fake-token:${aud}:${sub}`,
});
const AS_MARIA = auth("store", MARIA);
const AS_ADMIN = auth("admin", CARLOS);

const CREATED = "2026-01-01T10:00:00.000Z"; // makeUser

describe("rotas de usuários", () => {
  let app: App;
  let users: InMemoryUserRepository;

  beforeEach(async () => {
    users = new InMemoryUserRepository([
      makeUser({ passwordHash: "hashed:senha123" }, MARIA), // Maria Silva, maria@example.com
      makeUser({ name: personName("João Lima"), email: email("joao@example.com") }, JOAO),
      makeUser(
        {
          name: personName("Carlos Souza"),
          email: email("carlos@example.com"),
          role: UserRoleEnum.Admin,
        },
        CARLOS,
      ),
    ]);
    app = await makeTestApp({ repositories: { users } });
  });

  afterEach(() => app.close());

  describe("/users/me (token da loja)", () => {
    it("GET devolve o próprio perfil", async () => {
      const res = await app.inject({ method: "GET", url: "/users/me", headers: AS_MARIA });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        id: MARIA,
        name: "Maria Silva",
        email: "maria@example.com",
        role: "CUSTOMER",
        phone: "11987654321",
        createdAt: CREATED,
        updatedAt: CREATED,
      });
    });

    it("usuário do token não existe mais → 404", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/users/me",
        headers: auth("store", MISSING),
      });

      expect(res.statusCode).toBe(404);
    });

    it("PATCH atualiza só o usuário do token", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: "/users/me",
        headers: AS_MARIA,
        payload: { name: "Maria Souza", phone: null },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: MARIA, name: "Maria Souza", phone: null });
      expect((await users.findById(JOAO))?.name.value).toBe("João Lima");
    });

    it("PATCH com e-mail de outro usuário → 409", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: "/users/me",
        headers: AS_MARIA,
        payload: { email: "joao@example.com" },
      });

      expect(res.statusCode).toBe(409);
    });

    it("PATCH /password com a senha atual → 204 e grava o novo hash", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: "/users/me/password",
        headers: AS_MARIA,
        payload: {
          currentPassword: "senha123",
          newPassword: "nova-senha-456",
          newPasswordConfirm: "nova-senha-456",
        },
      });

      expect(res.statusCode).toBe(204);
      expect((await users.findById(MARIA))?.passwordHash).toBe("hashed:nova-senha-456");
    });

    it("PATCH /password com a senha atual errada → 422, sem trocar", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: "/users/me/password",
        headers: AS_MARIA,
        payload: {
          currentPassword: "errada123",
          newPassword: "nova-senha-456",
          newPasswordConfirm: "nova-senha-456",
        },
      });

      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: "invalid_current_password" });
      expect((await users.findById(MARIA))?.passwordHash).toBe("hashed:senha123");
    });

    it.each([
      ["GET", "/users/me"],
      ["PATCH", "/users/me"],
      ["PATCH", "/users/me/password"],
    ] as const)("%s %s sem token ou com token do painel → 401", async (method, url) => {
      for (const headers of [{}, AS_ADMIN]) {
        const res = await app.inject({ method, url, headers, payload: {} });
        expect(res.statusCode).toBe(401);
      }
    });
  });

  describe("consultas (token do painel)", () => {
    it("GET /users: os CUSTOMER por padrão, ordenados por nome", async () => {
      const res = await app.inject({ method: "GET", url: "/users", headers: AS_ADMIN });

      expect(res.statusCode).toBe(200);
      const body = res.json<{ items: { id: string }[] }>();
      expect(body.items.map((u) => u.id)).toEqual([JOAO, MARIA]);
      expect(body).toMatchObject({ pageSize: 10, nextCursor: null });
    });

    it("GET /users?role=ADMIN: só os admins", async () => {
      const res = await app.inject({ method: "GET", url: "/users?role=ADMIN", headers: AS_ADMIN });

      expect(res.json<{ items: { id: string }[] }>().items.map((u) => u.id)).toEqual([CARLOS]);
    });

    it("GET /users?pageSize=1: segue o nextCursor", async () => {
      const first = await app.inject({ method: "GET", url: "/users?pageSize=1", headers: AS_ADMIN });
      const { nextCursor } = first.json<{ nextCursor: string }>();

      const second = await app.inject({
        method: "GET",
        url: `/users?pageSize=1&cursor=${nextCursor}`,
        headers: AS_ADMIN,
      });
      expect(second.json()).toMatchObject({ items: [{ id: MARIA }], nextCursor: null });
    });

    it("GET /users?role=OUTRO → 400", async () => {
      const res = await app.inject({ method: "GET", url: "/users?role=OUTRO", headers: AS_ADMIN });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ location: "querystring", issues: [{ field: "role" }] });
    });

    it("GET /users/:id", async () => {
      const res = await app.inject({ method: "GET", url: `/users/${JOAO}`, headers: AS_ADMIN });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: JOAO, email: "joao@example.com" });
    });

    it("GET /users/by-email normaliza o e-mail", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/users/by-email?email=JOAO%40Example.com",
        headers: AS_ADMIN,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ id: JOAO });
    });

    it.each([`/users/${MISSING}`, "/users/by-email?email=ninguem%40example.com"])(
      "%s inexistente → 404",
      async (url) => {
        const res = await app.inject({ method: "GET", url, headers: AS_ADMIN });

        expect(res.statusCode).toBe(404);
        expect(res.json()).toMatchObject({ code: "user_not_found" });
      },
    );

    it("GET /users/:id com id que não é uuid → 400", async () => {
      const res = await app.inject({ method: "GET", url: "/users/abc", headers: AS_ADMIN });

      expect(res.statusCode).toBe(400);
    });

    it.each(["/users", `/users/${JOAO}`, "/users/by-email?email=joao%40example.com"])(
      "GET %s sem token ou com token da loja → 401",
      async (url) => {
        for (const headers of [{}, AS_MARIA]) {
          const res = await app.inject({ method: "GET", url, headers });
          expect(res.statusCode).toBe(401);
        }
      },
    );
  });
});
