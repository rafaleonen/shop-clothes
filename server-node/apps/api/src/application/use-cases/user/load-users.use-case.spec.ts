import { describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { makeUser } from "@test/factories/make-user";
import { email, personName } from "@test/helpers/value-objects";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { LoadUsers } from "./load-users.use-case";

const users = () =>
  new InMemoryUserRepository([
    makeUser({ name: personName("Maria Silva") }, "maria"),
    makeUser({ name: personName("João Lima"), email: email("joao@example.com") }, "joao"),
    makeUser(
      {
        name: personName("Carlos Souza"),
        email: email("carlos@example.com"),
        role: UserRoleEnum.Admin,
      },
      "carlos",
    ),
  ]);

describe("LoadUsers", () => {
  const sut = new LoadUsers(users());

  it("sem papel: só os CUSTOMER, ordenados por nome", async () => {
    expect((await sut.execute()).map((u) => u.id)).toEqual(["joao", "maria"]);
  });

  it("role ADMIN: só os admins", async () => {
    expect((await sut.execute({ role: UserRoleEnum.Admin })).map((u) => u.id)).toEqual([
      "carlos",
    ]);
  });

  it("papel sem usuários devolve lista vazia", async () => {
    const result = await new LoadUsers(new InMemoryUserRepository()).execute();

    expect(result).toEqual([]);
  });
});
