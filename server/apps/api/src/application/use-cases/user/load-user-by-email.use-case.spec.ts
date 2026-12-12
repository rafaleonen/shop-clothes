import { describe, expect, it } from "vitest";
import { UserNotFoundError } from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { LoadUserByEmail } from "./load-user-by-email.use-case";

describe("LoadUserByEmail", () => {
  const sut = new LoadUserByEmail(new InMemoryUserRepository([makeUser()]));

  it.each(["maria@example.com", "  MARIA@Example.COM "])(
    "encontra pelo e-mail normalizado (%j)",
    async (raw) => {
      expect(expectRight(await sut.execute({ email: raw })).id).toBe("user-1");
    },
  );

  it.each(["joao@example.com", "nao-e-email"])(
    "%j → UserNotFoundError",
    async (raw) => {
      expect(expectLeft(await sut.execute({ email: raw }))).toBeInstanceOf(
        UserNotFoundError,
      );
    },
  );
});
