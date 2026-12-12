import { beforeEach, describe, expect, it } from "vitest";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  EmailAlreadyInUseError,
  UserNotFoundError,
} from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { FixedClock } from "@test/fakes/fixed-clock";
import { expectLeft, expectRight } from "@test/helpers/either";
import { email, personName } from "@test/helpers/value-objects";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { UpdateUser } from "./update-user.use-case";

const CREATED = new Date("2026-01-01T10:00:00Z"); // o de makeUser
const NOW = new Date("2026-03-01T12:00:00Z");

describe("UpdateUser", () => {
  let users: InMemoryUserRepository;
  let sut: UpdateUser;

  const stored = async () => users.findById("user-1");

  beforeEach(() => {
    users = new InMemoryUserRepository([
      makeUser(), // Maria, maria@example.com, 11987654321
      makeUser({ name: personName("Carlos Souza"), email: email("carlos@example.com") }, "user-2"),
    ]);
    sut = new UpdateUser(users, new FixedClock(NOW));
  });

  it("atualiza nome, e-mail (normalizado) e telefone; mexe só no updatedAt", async () => {
    expectRight(
      await sut.execute({
        userId: "user-1",
        name: "Maria Souza",
        email: "Maria.Souza@Example.com",
        phone: "21912345678",
      }),
    );

    const user = await stored();
    expect(user?.name.value).toBe("Maria Souza");
    expect(user?.email.value).toBe("maria.souza@example.com");
    expect(user?.phone?.value).toBe("21912345678");
    expect(user?.updatedAt).toEqual(NOW);
    expect(user?.createdAt).toEqual(CREATED);
  });

  it("campos ausentes não mudam", async () => {
    expectRight(await sut.execute({ userId: "user-1", name: "Maria Souza" }));

    const user = await stored();
    expect(user?.email.value).toBe("maria@example.com");
    expect(user?.phone?.value).toBe("11987654321");
  });

  it("phone null remove o telefone", async () => {
    expectRight(await sut.execute({ userId: "user-1", phone: null }));

    expect((await stored())?.phone).toBeNull();
  });

  it("manter o próprio e-mail não conflita", async () => {
    expectRight(await sut.execute({ userId: "user-1", email: "MARIA@example.com" }));
  });

  it("e-mail de outro usuário → EmailAlreadyInUseError, sem gravar nada", async () => {
    const error = expectLeft(
      await sut.execute({ userId: "user-1", name: "Maria Souza", email: "carlos@example.com" }),
    );

    expect(error).toBeInstanceOf(EmailAlreadyInUseError);
    const user = await stored();
    expect(user?.name.value).toBe("Maria Silva");
    expect(user?.updatedAt).toEqual(CREATED);
  });

  it.each([
    [{ name: "" }, "PersonName"],
    [{ email: "x" }, "email"],
    [{ phone: "abc" }, "Phone"],
  ])("entrada inválida %o → InvalidValueError(%s), sem gravar", async (override, field) => {
    const error = expectLeft(await sut.execute({ userId: "user-1", ...override }));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field });
    expect((await stored())?.updatedAt).toEqual(CREATED);
  });

  it("inexistente → UserNotFoundError", async () => {
    expect(expectLeft(await sut.execute({ userId: "missing", name: "X" }))).toBeInstanceOf(
      UserNotFoundError,
    );
  });
});
