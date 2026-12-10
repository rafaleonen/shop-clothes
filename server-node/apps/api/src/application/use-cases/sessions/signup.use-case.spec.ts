import { beforeEach, describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { EmailAlreadyInUseError } from "@/domain/errors/user.errors";
import { CreateUser } from "@/application/use-cases/user/create-user.use-case";
import { makeUser } from "@test/factories/make-user";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { SessionIssuer } from "./session-issuer";
import { Signup, type SignupInput } from "./signup.use-case";

const input = (override: Partial<SignupInput> = {}): SignupInput => ({
  name: "Ana Costa",
  email: "ana@example.com",
  password: "senha123",
  passwordConfirm: "senha123",
  ...override,
});

describe("Signup", () => {
  let users: InMemoryUserRepository;
  let refreshTokens: InMemoryRefreshTokenRepository;
  let sut: Signup;

  beforeEach(() => {
    users = new InMemoryUserRepository([makeUser()]); // maria@example.com
    refreshTokens = new InMemoryRefreshTokenRepository();
    const clock = new FixedClock();
    sut = new Signup(
      new CreateUser(users, new SequentialIdGenerator("new-user"), new FakeHasher(), clock),
      new SessionIssuer(
        refreshTokens,
        new FakeRefreshTokenGenerator(),
        new FakeTokenGenerator(),
        new SequentialIdGenerator("token"),
        clock,
        60_000,
      ),
    );
  });

  it("cria um CUSTOMER e já abre a sessão da loja", async () => {
    const session = expectRight(await sut.execute(input()));

    expect(session.user).toMatchObject({ id: "new-user-1", role: UserRoleEnum.Customer });
    expect(session.accessToken).toBe("fake-token:store:new-user-1");
    expect(session.refreshToken).toBe("refresh-1");
    expect(users.items).toHaveLength(2);
    expect(refreshTokens.items.map((t) => t.userId)).toEqual(["new-user-1"]);
  });

  it("erro do cadastro (e-mail em uso) passa adiante, sem abrir sessão", async () => {
    const error = expectLeft(await sut.execute(input({ email: "maria@example.com" })));

    expect(error).toBeInstanceOf(EmailAlreadyInUseError);
    expect(refreshTokens.items).toEqual([]);
  });
});
