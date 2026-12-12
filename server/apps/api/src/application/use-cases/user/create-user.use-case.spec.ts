import { beforeEach, describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  EmailAlreadyInUseError,
  PasswordsAreDifferentError,
} from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FixedClock } from "@test/fakes/fixed-clock";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { CreateUser, type CreateUserInput } from "./create-user.use-case";

const NOW = new Date("2026-03-01T12:00:00Z");

const input = (override: Partial<CreateUserInput> = {}): CreateUserInput => ({
  name: "João Lima",
  email: "  Joao@Example.com ",
  password: "senha123",
  passwordConfirm: "senha123",
  phone: "(11) 91234-5678",
  ...override,
});

describe("CreateUser", () => {
  let users: InMemoryUserRepository;
  let sut: CreateUser;

  beforeEach(() => {
    users = new InMemoryUserRepository([makeUser()]); // maria@example.com
    sut = new CreateUser(users, { generate: () => "user-new" }, new FakeHasher(), new FixedClock(NOW));
  });

  it("cria um CUSTOMER com e-mail normalizado, senha em hash e datas do relógio", async () => {
    const user = expectRight(await sut.execute(input()));

    expect(user.id).toBe("user-new");
    expect(user.role).toBe(UserRoleEnum.Customer);
    const saved = await users.findById("user-new");
    expect(saved?.email.value).toBe("joao@example.com");
    expect(saved?.phone?.value).toBe("11912345678");
    expect(saved?.passwordHash).toBe("hashed:senha123");
    expect(saved?.createdAt).toEqual(NOW);
    expect(saved?.updatedAt).toEqual(NOW);
  });

  it("telefone é opcional", async () => {
    const { phone: _, ...withoutPhone } = input();

    const user = expectRight(await sut.execute(withoutPhone));

    expect(user.phone).toBeNull();
  });

  it("e-mail já usado (mesmo com outra caixa) → EmailAlreadyInUseError, sem gravar", async () => {
    const error = expectLeft(await sut.execute(input({ email: "MARIA@example.com" })));

    expect(error).toBeInstanceOf(EmailAlreadyInUseError);
    expect(users.items).toHaveLength(1);
  });

  it("confirmação diferente → PasswordsAreDifferentError, sem gravar", async () => {
    const error = expectLeft(await sut.execute(input({ passwordConfirm: "senha124" })));

    expect(error).toBeInstanceOf(PasswordsAreDifferentError);
    expect(users.items).toHaveLength(1);
  });

  it.each([
    [{ name: " " }, "PersonName"],
    [{ email: "sem-arroba" }, "email"],
    [{ password: "curta", passwordConfirm: "curta" }, "Password"],
    [{ phone: "123" }, "Phone"],
  ])("entrada inválida %o → InvalidValueError(%s), sem gravar", async (override, field) => {
    const error = expectLeft(await sut.execute(input(override)));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field });
    expect(users.items).toHaveLength(1);
  });
});
