import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { CardLast4 } from "./card-last4.vo";
import { InvalidValueError } from "../errors/shared.errors";

describe("CardLast4", () => {
  describe("of", () => {
    it.each(["0001", "0004", "1234", "9999"])("aceita %s", (raw) => {
      expect(expectRight(CardLast4.of(raw)).value).toBe(raw);
    });

    it("remove espaços nas pontas", () => {
      expect(expectRight(CardLast4.of("  0001 ")).value).toBe("0001");
    });

    it.each([
      ["vazio", ""],
      ["3 dígitos", "001"],
      ["5 dígitos", "00011"],
      ["letras", "00a1"],
      ["número do cartão inteiro", "4111111111110001"],
      ["espaço no meio", "00 1"],
    ])("rejeita %s", (_, raw) => {
      expect(expectLeft(CardLast4.of(raw))).toBeInstanceOf(InvalidValueError);
    });

    it("expõe o campo inválido no erro", () => {
      expect(expectLeft(CardLast4.of("12"))).toMatchObject({
        field: "CardLast4",
        code: "invalid_value",
      });
    });
  });

  it("restore reconstrói sem validar", () => {
    expect(CardLast4.restore("0002").value).toBe("0002");
  });

  it("masked exibe só o final", () => {
    expect(CardLast4.restore("0001").masked).toBe("•••• 0001");
  });

  it("é igual por valor", () => {
    expect(CardLast4.restore("0001").equals(CardLast4.restore("0001"))).toBe(
      true,
    );
    expect(CardLast4.restore("0001").equals(CardLast4.restore("0002"))).toBe(
      false,
    );
  });
});
