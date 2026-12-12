import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { PersonName } from "./person-name.vo";
import { InvalidValueError } from "../errors/shared.errors";

describe("PersonName", () => {
  describe("of", () => {
    it("aceita um nome e remove espaços nas pontas", () => {
      expect(expectRight(PersonName.of("  Maria Silva ")).value).toBe(
        "Maria Silva",
      );
    });

    it.each([
      ["vazio", ""],
      ["só espaços", "   "],
    ])("rejeita %s", (_, raw) => {
      const error = expectLeft(PersonName.of(raw));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({
        field: "PersonName",
        code: "invalid_value",
      });
    });
  });

  describe("restore", () => {
    it("reconstrói sem validar", () => {
      expect(PersonName.restore("").value).toBe("");
    });
  });

  describe("equals", () => {
    it("é igual quando o valor normalizado é igual", () => {
      const a = expectRight(PersonName.of(" Maria"));
      const b = expectRight(PersonName.of("Maria"));
      expect(a.equals(b)).toBe(true);
    });
  });
});
