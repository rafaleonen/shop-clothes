import { describe, expect, it } from "vitest";
import { UserNotFoundError } from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { LoadUserById } from "./load-user-by-id.use-case";

describe("LoadUserById", () => {
  const sut = new LoadUserById(new InMemoryUserRepository([makeUser()]));

  it("devolve o usuário do id", async () => {
    const user = expectRight(await sut.execute({ userId: "user-1" }));

    expect(user.email.value).toBe("maria@example.com");
  });

  it("inexistente → UserNotFoundError", async () => {
    const error = expectLeft(await sut.execute({ userId: "missing" }));

    expect(error).toBeInstanceOf(UserNotFoundError);
    expect(error).toMatchObject({ code: "user_not_found", kind: "not_found" });
  });
});
