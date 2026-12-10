import { beforeEach, describe, expect, it } from "vitest";
import { Login } from "@/application/use-cases/sessions/login.use-case";
import { Logout } from "@/application/use-cases/sessions/logout.use-case";
import { RefreshSession } from "@/application/use-cases/sessions/refresh-session.use-case";
import { SessionIssuer } from "@/application/use-cases/sessions/session-issuer";
import { Signup } from "@/application/use-cases/sessions/signup.use-case";
import { CreateUser } from "@/application/use-cases/user/create-user.use-case";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { HttpOnlyCookie } from "@/presentation/cookie/http-only-cookie";
import { makeUser } from "@test/factories/make-user";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { ReplySpy } from "@test/fakes/reply-spy";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { email } from "@test/helpers/value-objects";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { SessionController } from "./session.controller";

const TTL_SECONDS = 3600;
const cookie = (aud: "store" | "admin") =>
  new HttpOnlyCookie({
    name: `${aud}_refresh_token`,
    path: `/sessions/${aud}`,
    maxAgeSeconds: TTL_SECONDS,
    secure: true,
  });

describe("SessionController", () => {
  let refreshTokens: InMemoryRefreshTokenRepository;
  let spy: ReplySpy;
  let sut: SessionController;

  beforeEach(() => {
    // FakeHasher: hash("senha123") = "hashed:senha123".
    const users = new InMemoryUserRepository([
      makeUser({ passwordHash: "hashed:senha123" }, "maria"),
      makeUser(
        { email: email("carlos@example.com"), role: UserRoleEnum.Admin, passwordHash: "hashed:senha123" },
        "carlos",
      ),
    ]);
    refreshTokens = new InMemoryRefreshTokenRepository();
    const hasher = new FakeHasher();
    const generator = new FakeRefreshTokenGenerator();
    const tokens = new FakeTokenGenerator();
    const ids = new SequentialIdGenerator();
    const clock = new FixedClock();
    const issuer = new SessionIssuer(refreshTokens, generator, tokens, ids, clock, TTL_SECONDS * 1000);
    spy = new ReplySpy();
    sut = new SessionController(
      {
        login: new Login(users, hasher, issuer),
        signup: new Signup(new CreateUser(users, ids, hasher, clock), issuer),
        refresh: new RefreshSession(refreshTokens, users, generator, tokens, ids, clock, TTL_SECONDS * 1000),
        logout: new Logout(refreshTokens, generator, clock),
      },
      { store: cookie("store"), admin: cookie("admin") },
    );
  });

  it("login: devolve o access token e grava o refresh token só no cookie da audience", async () => {
    const body = await sut.login("admin", { email: "carlos@example.com", password: "senha123" }, spy.reply);

    expect(body).toMatchObject({ accessToken: "fake-token:admin:carlos", user: { id: "carlos" } });
    expect(body).not.toHaveProperty("refreshToken");
    expect(spy.cookies.get("admin_refresh_token")).toEqual({
      value: "refresh-1",
      options: {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/sessions/admin",
        maxAge: TTL_SECONDS,
      },
    });
    expect(spy.cookies.has("store_refresh_token")).toBe(false);
  });

  it("login recusado: 401 e nenhum cookie", async () => {
    await sut.login("store", { email: "maria@example.com", password: "errada" }, spy.reply);

    expect(spy.statusCode).toBe(401);
    expect(spy.body).toMatchObject({ code: "invalid_credentials" });
    expect(spy.cookies.size).toBe(0);
  });

  it("signup: 201 e cookie da loja", async () => {
    await sut.signup(
      { name: "Ana", email: "ana@example.com", password: "senha123", passwordConfirm: "senha123" },
      spy.reply,
    );

    expect(spy.statusCode).toBe(201);
    expect(spy.cookies.get("store_refresh_token")?.value).toBe("refresh-1");
  });

  it("refresh: lê o cookie da audience e grava o novo", async () => {
    await sut.login("store", { email: "maria@example.com", password: "senha123" }, spy.reply);

    const next = new ReplySpy();
    const body = await sut.refresh("store", { cookies: { store_refresh_token: "refresh-1" } }, next.reply);

    expect(body).toMatchObject({ accessToken: "fake-token:store:maria" });
    expect(next.cookies.get("store_refresh_token")?.value).toBe("refresh-2");
  });

  it("refresh recusado: 401 e apaga o cookie", async () => {
    await sut.refresh("store", { cookies: { store_refresh_token: "inventado" } }, spy.reply);

    expect(spy.statusCode).toBe(401);
    expect(spy.clearedCookies).toEqual(["store_refresh_token"]);
  });

  it("logout: revoga a sessão, apaga o cookie e responde 204", async () => {
    await sut.login("store", { email: "maria@example.com", password: "senha123" }, new ReplySpy().reply);

    await sut.logout("store", { cookies: { store_refresh_token: "refresh-1" } }, spy.reply);

    expect(spy.statusCode).toBe(204);
    expect(spy.clearedCookies).toEqual(["store_refresh_token"]);
    expect(refreshTokens.items[0]?.isRevoked).toBe(true);
  });

  it("logout sem cookie: 204 mesmo assim", async () => {
    await sut.logout("admin", { cookies: {} }, spy.reply);

    expect(spy.statusCode).toBe(204);
  });
});
