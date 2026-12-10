import { beforeEach, describe, expect, it } from "vitest";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  InvalidCurrentPasswordError,
  PasswordsAreDifferentError,
  UserNotFoundError,
} from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FixedClock } from "@test/fakes/fixed-clock";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import {
  ChangeUserPassword,
  type ChangeUserPasswordInput,
} from "./change-user-password.use-case";

const NOW = new Date("2026-03-01T12:00:00Z");
const ORIGINAL_HASH = "hashed:senha123"; // FakeHasher: hash("senha123")

const input = (override: Partial<ChangeUserPasswordInput> = {}): ChangeUserPasswordInput => ({
  userId: "user-1",
  currentPassword: "senha123",
  newPassword: "nova-senha-456",
  newPasswordConfirm: "nova-senha-456",
  ...override,
});

describe("ChangeUserPassword", () => {
  let users: InMemoryUserRepository;
  let sut: ChangeUserPassword;

  const storedHash = async () => (await users.findById("user-1"))?.passwordHash;

  beforeEach(() => {
    users = new InMemoryUserRepository([makeUser({ passwordHash: ORIGINAL_HASH })]);
    sut = new ChangeUserPassword(users, new FakeHasher(), new FixedClock(NOW));
  });

  it("grava o hash da nova senha e atualiza updatedAt", async () => {
    expectRight(await sut.execute(input()));

    const user = await users.findById("user-1");
    expect(user?.passwordHash).toBe("hashed:nova-senha-456");
    expect(user?.updatedAt).toEqual(NOW);
  });

  it("senha atual errada → InvalidCurrentPasswordError, sem trocar", async () => {
    const error = expectLeft(await sut.execute(input({ currentPassword: "errada123" })));

    expect(error).toBeInstanceOf(InvalidCurrentPasswordError);
    expect(error).toMatchObject({ code: "invalid_current_password", kind: "validation" });
    expect(await storedHash()).toBe(ORIGINAL_HASH);
  });

  it("confirmação diferente → PasswordsAreDifferentError, sem trocar", async () => {
    const error = expectLeft(await sut.execute(input({ newPasswordConfirm: "outra-senha" })));

    expect(error).toBeInstanceOf(PasswordsAreDifferentError);
    expect(await storedHash()).toBe(ORIGINAL_HASH);
  });

  it("nova senha curta → InvalidValueError(Password), sem trocar", async () => {
    const error = expectLeft(
      await sut.execute(input({ newPassword: "curta", newPasswordConfirm: "curta" })),
    );

    expect(error).toMatchObject({ field: "Password" });
    expect(error).toBeInstanceOf(InvalidValueError);
    expect(await storedHash()).toBe(ORIGINAL_HASH);
  });

  it("usuário inexistente → UserNotFoundError", async () => {
    expect(expectLeft(await sut.execute(input({ userId: "missing" })))).toBeInstanceOf(
      UserNotFoundError,
    );
  });
});
