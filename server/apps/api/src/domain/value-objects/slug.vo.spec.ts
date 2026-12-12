import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Slug } from "./slug.vo";
import { InvalidValueError } from "../errors/shared.errors";

describe("Slug", () => {
  describe("of", () => {
    it.each([
      "camisetas",
      "camisetas-masculinas",
      "a",
      "verao-2026",
      "a".repeat(100),
    ])("aceita %s", (raw) => {
      expect(expectRight(Slug.of(raw)).value).toBe(raw);
    });

    it("normaliza maiúsculas e espaços nas pontas", () => {
      expect(expectRight(Slug.of("  Camisetas-Basicas ")).value).toBe(
        "camisetas-basicas",
      );
    });

    it.each([
      ["vazio", ""],
      ["espaço no meio", "camisetas basicas"],
      ["hífen no início", "-camisetas"],
      ["hífen no fim", "camisetas-"],
      ["hífen duplo", "camisetas--basicas"],
      ["acento", "calçados"],
      ["underscore", "camisetas_basicas"],
      ["longo demais", "a".repeat(101)],
    ])("rejeita %s", (_, raw) => {
      const error = expectLeft(Slug.of(raw));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({ field: "Slug" });
    });
  });

  describe("fromText", () => {
    it.each([
      ["Camisetas", "camisetas"],
      ["Camisetas Masculinas", "camisetas-masculinas"],
      ["Calçados & Acessórios", "calcados-acessorios"],
      ["  Verão 2026!! ", "verao-2026"],
      ["Moda---Praia", "moda-praia"],
    ])("gera %j → %s", (text, expected) => {
      expect(expectRight(Slug.fromText(text)).value).toBe(expected);
    });

    it.each(["", "   ", "!!!", "—"])(
      "retorna left quando não sobra nada (%j)",
      (text) => {
        expect(expectLeft(Slug.fromText(text))).toMatchObject({
          field: "Slug",
        });
      },
    );
  });

  describe("restore", () => {
    it("reconstrói sem validar", () => {
      expect(Slug.restore("Qualquer Coisa").value).toBe("Qualquer Coisa");
    });
  });

  describe("equals", () => {
    it("é igual quando o valor normalizado é igual", () => {
      expect(
        expectRight(Slug.of("Camisetas")).equals(
          expectRight(Slug.of("camisetas")),
        ),
      ).toBe(true);
    });
  });
});
