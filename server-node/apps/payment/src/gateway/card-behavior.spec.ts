import { describe, expect, it } from "vitest";
import { DECLINE_REASON, decideCharge, isUnavailableFor } from "./card-behavior";

describe("isUnavailableFor", () => {
  it.each([
    ["0001", 1, false],
    ["0002", 1, false],
    ["0003", 1, true],
    ["0003", 2, true],
    ["0003", 3, false], // aceita na 3ª tentativa da chave
    ["0003", 4, false],
    ["0004", 1, true],
    ["0004", 10, true],
    ["4242", 1, false],
  ])("final %s, tentativa %i → %s", (card, attempt, expected) => {
    expect(isUnavailableFor(card, attempt)).toBe(expected);
  });
});

describe("decideCharge", () => {
  it("0002 é recusado sem saldo", () => {
    expect(decideCharge("0002")).toEqual({ status: "DECLINED", reason: DECLINE_REASON });
  });

  it.each(["0001", "0003", "4242"])("%s é aprovado", (card) => {
    expect(decideCharge(card)).toEqual({ status: "APPROVED" });
  });
});
