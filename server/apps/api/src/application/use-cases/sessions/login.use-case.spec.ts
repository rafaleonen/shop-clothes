import { beforeEach, describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { InvalidCredentialsError } from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { expectLeft, expectRight } from "@test/helpers/either";
import { email } from "@test/helpers/value-objects";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { Login, type LoginInput } from "./login.use-case";
import { SessionIssuer } from "./session-issuer";

// FakeHasher: hash("senha123") = "hashed:senha123".
const PASSWORD_HASH = "hashed:senha123";

describe("Login", () => {
  let hasher: FakeHasher;
  let refreshTokens: InMemoryRefreshTokenRepository;
  let sut: Login;

  beforeEach(() => {
    const users = new InMemoryUserRepository([
      makeUser({ passwordHash: PASSWORD_HASH }, "maria"), // CUSTOMER, maria@example.com
      makeUser(
        {
          email: email("carlos@example.com"),
          role: UserRoleEnum.Admin,
          passwordHash: PASSWORD_HASH,
        },
        "carlos",
      ),
    ]);
    hasher = new FakeHasher();
    refreshTokens = new InMemoryRefreshTokenRepository();
    const sessions = new SessionIssuer(
      refreshTokens,
      new FakeRefreshTokenGenerator(),
      new FakeTokenGenerator(),
      new SequentialIdGenerator(),
      new FixedClock(),
      60_000,
    );
    sut = new Login(users, hasher, sessions);
  });

  const login = (override: Partial<LoginInput> = {}) =>
    sut.execute({
      email: "maria@example.com",
      password: "senha123",
      audience: "store",
      ...override,
    });

  it.each([
    ["cliente na loja", "maria@example.com", "store", "maria"],
    ["admin na loja", "carlos@example.com", "store", "carlos"],
    ["admin no painel", "carlos@example.com", "admin", "carlos"],
  ] as const)("%s: abre a sessão da audience pedida", async (_, mail, audience, id) => {
    const session = expectRight(await login({ email: mail, audience }));

    expect(session.user.id).toBe(id);
    expect(session.accessToken).toBe(`fake-token:${audience}:${id}`);
    expect(refreshTokens.items).toHaveLength(1);
  });

  it("normaliza o e-mail como no cadastro", async () => {
    expectRight(await login({ email: "  MARIA@Example.com " }));
  });

  it.each([
    ["senha errada", { password: "errada123" }],
    ["e-mail inexistente", { email: "ninguem@example.com" }],
    ["e-mail malformado", { email: "nao-e-email" }],
    ["cliente no painel", { audience: "admin" as const }],
  ])("%s → InvalidCredentialsError, sem abrir sessão", async (_, override) => {
    const error = expectLeft(await login(override));

    expect(error).toBeInstanceOf(InvalidCredentialsError);
    expect(error).toMatchObject({ code: "invalid_credentials", kind: "unauthorized" });
    expect(refreshTokens.items).toEqual([]);
  });

  it("e-mail inexistente gasta o tempo de um compare (sem vazar quem tem conta)", async () => {
    await login({ email: "ninguem@example.com" });
    await login({ email: "nao-e-email" });

    expect(hasher.simulatedCompares).toBe(2);
  });

  it("usuário existente não simula: o compare real já gasta o tempo", async () => {
    await login({ password: "errada123" });

    expect(hasher.simulatedCompares).toBe(0);
  });
});
