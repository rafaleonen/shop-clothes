import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { ProductName } from "./product-name.vo";
import { PersonName } from "./person-name.vo";
import { InvalidValueError } from "../errors/shared.errors";

describe("ProductName", () => {
  describe("of", () => {
    it("aceita um nome e remove espaços nas pontas", () => {
      expect(expectRight(ProductName.of("  Camiseta Básica ")).value).toBe(
        "Camiseta Básica",
      );
    });

    it.each([
      ["vazio", ""],
      ["só espaços", "   "],
      ["só whitespace", "\t\n"],
    ])("rejeita %s", (_, raw) => {
      const error = expectLeft(ProductName.of(raw));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({
        field: "ProductName",
        code: "invalid_value",
      });
    });
  });

  describe("restore", () => {
    it("reconstrói sem validar", () => {
      expect(ProductName.restore("  ").value).toBe("  ");
    });
  });

  describe("toString", () => {
    it("devolve o valor", () => {
      expect(String(expectRight(ProductName.of("Camiseta")))).toBe("Camiseta");
    });
  });

  describe("equals", () => {
    it("é igual quando o valor normalizado é igual", () => {
      const a = expectRight(ProductName.of("Camiseta "));
      const b = expectRight(ProductName.of("Camiseta"));
      expect(a.equals(b)).toBe(true);
    });

    it("é diferente quando os valores diferem", () => {
      const a = expectRight(ProductName.of("Camiseta"));
      const b = expectRight(ProductName.of("Calça"));
      expect(a.equals(b)).toBe(false);
    });

    it("não é igual a um PersonName com o mesmo texto", () => {
      const product = expectRight(ProductName.of("Rafael"));
      const person = expectRight(PersonName.of("Rafael"));
      expect(product.equals(person)).toBe(false);
    });
  });
});
