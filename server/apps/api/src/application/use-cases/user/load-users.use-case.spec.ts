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

const ids = (page: { items: readonly { id: string }[] }) => page.items.map((u) => u.id);

describe("LoadUsers", () => {
  const sut = new LoadUsers(users());

  it("sem parâmetros: só os CUSTOMER, ordenados por nome, sem próxima página", async () => {
    const page = await sut.execute();

    expect(ids(page)).toEqual(["joao", "maria"]);
    expect(page.nextCursor).toBeNull();
  });

  it("role ADMIN: só os admins", async () => {
    expect(ids(await sut.execute({ role: UserRoleEnum.Admin }))).toEqual(["carlos"]);
  });

  it("segue o cursor (nome, id) até a última página", async () => {
    const first = await sut.execute({ pageSize: 1 });
    expect(ids(first)).toEqual(["joao"]);

    const second = await sut.execute({ cursor: first.nextCursor!, pageSize: 1 });
    expect(ids(second)).toEqual(["maria"]);
    expect(second.nextCursor).toBeNull();
  });

  it("papel sem usuários devolve página vazia", async () => {
    const result = await new LoadUsers(new InMemoryUserRepository()).execute();

    expect(result).toEqual({ items: [], nextCursor: null });
  });
});
