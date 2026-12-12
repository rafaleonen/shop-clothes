import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { Phone } from "./phone.vo";
import { InvalidValueError } from "../errors/shared.errors";

const phone = (raw: string): Phone => expectRight(Phone.create(raw));

describe("Phone", () => {
  describe("create", () => {
    it.each([
      ["fixo com DDD (10 dígitos)", "1134567890"],
      ["celular com DDD (11 dígitos)", "11987654321"],
      ["fixo com DDI (12 dígitos)", "551134567890"],
      ["celular com DDI (13 dígitos)", "5511987654321"],
    ])("aceita %s", (_, raw) => {
      expect(expectRight(Phone.create(raw)).value).toBe(raw);
    });

    it.each([
      ["máscara de celular", "(11) 98765-4321", "11987654321"],
      ["máscara de fixo", "(11) 3456-7890", "1134567890"],
      ["DDI com +", "+55 11 98765-4321", "5511987654321"],
      ["pontos e espaços", " 11.98765.4321 ", "11987654321"],
    ])("guarda só os dígitos: %s", (_, raw, expected) => {
      expect(expectRight(Phone.create(raw)).value).toBe(expected);
    });

    it.each([
      ["vazio", ""],
      ["sem dígitos", "abc-def"],
      ["9 dígitos", "987654321"],
      ["14 dígitos", "55119876543210"],
    ])("rejeita %s", (_, raw) => {
      const error = expectLeft(Phone.create(raw));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({ field: "Phone", code: "invalid_value" });
      expect(error.message).toContain("Invalid phone.");
    });
  });

  describe("restore", () => {
    it("reconstrói com o valor exato, sem validar", () => {
      expect(Phone.restore("123").value).toBe("123");
    });
  });

  describe("formatted", () => {
    it("formata celular (11 dígitos) como (DD) 9XXXX-XXXX", () => {
      expect(phone("11987654321").formatted()).toBe("(11) 98765-4321");
    });

    it("formata fixo (10 dígitos) como (DD) XXXX-XXXX", () => {
      expect(phone("1134567890").formatted()).toBe("(11) 3456-7890");
    });
  });

  describe("equals", () => {
    it("é igual quando os dígitos são iguais, mesmo com máscaras diferentes", () => {
      expect(phone("(11) 98765-4321").equals(phone("11987654321"))).toBe(true);
    });

    it("é diferente quando os dígitos diferem", () => {
      expect(phone("11987654321").equals(phone("11987654322"))).toBe(false);
    });

    it("é diferente de undefined", () => {
      expect(phone("11987654321").equals(undefined)).toBe(false);
    });
  });
});
