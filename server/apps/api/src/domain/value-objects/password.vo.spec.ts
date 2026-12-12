import { describe, expect, it } from "vitest";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Password } from "./password.vo";

describe("Password", () => {
  it.each([
    ["o mínimo exato", "a".repeat(Password.MIN_LENGTH)],
    ["o máximo exato", "a".repeat(Password.MAX_LENGTH)],
    ["espaços nas pontas (sem trim)", "  senha123  "],
  ])("aceita %s", (_, raw) => {
    expect(expectRight(Password.of(raw)).value).toBe(raw);
  });

  it.each([
    ["vazia", ""],
    ["um abaixo do mínimo", "a".repeat(Password.MIN_LENGTH - 1)],
    ["um acima do máximo", "a".repeat(Password.MAX_LENGTH + 1)],
  ])("rejeita %s", (_, raw) => {
    const error = expectLeft(Password.of(raw));

    expect(error).toBeInstanceOf(InvalidValueError);
    expect(error).toMatchObject({ field: "Password" });
  });

  it("não expõe o valor em string nem em JSON", () => {
    const password = expectRight(Password.of("segredo-123"));

    expect(String(password)).toBe("[REDACTED]");
    expect(JSON.stringify({ password })).toBe('{"password":"[REDACTED]"}');
  });
});
