import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Email } from "./email.vo";
import { InvalidValueError } from "../errors/shared.errors";

const email = (raw: string): Email => expectRight(Email.create(raw));

describe("Email", () => {
  describe("create", () => {
    it.each([
      "rafael@example.com",
      "rafael.leonen@example.com.br",
      "rafael+loja@sub.example.io",
      "a@b.co",
    ])("aceita %s", (raw) => {
      expect(expectRight(Email.create(raw)).value).toBe(raw);
    });

    it.each([
      ["maiúsculas", "Rafael@Example.COM", "rafael@example.com"],
      ["espaços nas pontas", "  rafael@example.com ", "rafael@example.com"],
      [
        "maiúsculas e whitespace",
        "\tRAFAEL@EXAMPLE.COM\n",
        "rafael@example.com",
      ],
    ])("normaliza %s", (_, raw, expected) => {
      expect(expectRight(Email.create(raw)).value).toBe(expected);
    });

    it.each([
      ["vazio", ""],
      ["só espaços", "   "],
    ])("rejeita %s como obrigatório", (_, raw) => {
      const error = expectLeft(Email.create(raw));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({ field: "email" });
      expect(error.message).toContain("Email is mandatory");
    });

    it("aceita exatamente 255 caracteres", () => {
      const raw = `${"a".repeat(255 - "@example.com".length)}@example.com`;
      expect(raw).toHaveLength(255);
      expect(expectRight(Email.create(raw)).value).toBe(raw);
    });

    it("rejeita mais de 255 caracteres", () => {
      const raw = `${"a".repeat(256 - "@example.com".length)}@example.com`;
      const error = expectLeft(Email.create(raw));
      expect(error).toMatchObject({ field: "email" });
      expect(error.message).toContain("Email too long.");
    });

    it("mede o tamanho depois do trim", () => {
      const raw = `${"a".repeat(255 - "@example.com".length)}@example.com`;
      expect(expectRight(Email.create(`  ${raw}  `)).value).toBe(raw);
    });

    it.each([
      ["sem @", "rafael.example.com"],
      ["sem usuário", "@example.com"],
      ["sem domínio", "rafael@"],
      ["sem ponto no domínio", "rafael@example"],
      ["TLD com 1 caractere", "rafael@example.c"],
      ["dois @", "rafael@@example.com"],
      ["espaço no meio", "rafael leonen@example.com"],
    ])("rejeita formato inválido: %s", (_, raw) => {
      const error = expectLeft(Email.create(raw));
      expect(error).toMatchObject({ field: "email", code: "invalid_value" });
      expect(error.message).toContain("Invalid email.");
    });
  });

  describe("restore", () => {
    it("reconstrói com o valor exato, sem validar nem normalizar", () => {
      expect(Email.restore("Rafael@Example.com").value).toBe(
        "Rafael@Example.com",
      );
    });
  });

  describe("equals", () => {
    it("é igual quando o valor normalizado é igual", () => {
      expect(
        email("RAFAEL@example.com ").equals(email("rafael@example.com")),
      ).toBe(true);
    });

    it("é diferente quando os valores diferem", () => {
      expect(email("a@example.com").equals(email("b@example.com"))).toBe(false);
    });

    it("é diferente de undefined", () => {
      expect(email("a@example.com").equals(undefined)).toBe(false);
    });
  });
});
