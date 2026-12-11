import { describe, expect, it } from "vitest";
import { orderNumberOf, prefixTsQuery } from "./full-text-search";

describe("prefixTsQuery", () => {
  it.each([
    ["camiseta", "camiseta:*"],
    ["  Cami   Bran ", "cami:* & bran:*"],
    ["CAM-001", "cam:* & 001:*"],
    ["calça", "calça:*"],
    // Operadores do tsquery são só separadores: o texto nunca vira sintaxe.
    ["a & b | !c", "a:* & b:* & c:*"],
    ["x:* 'y'", "x:* & y:*"],
  ])("%j → %j", (search, expected) => {
    expect(prefixTsQuery(search)).toBe(expected);
  });

  it.each(["", "   ", "--", "&|!"])("%j: nada pesquisável → null", (search) => {
    expect(prefixTsQuery(search)).toBeNull();
  });
});

describe("orderNumberOf", () => {
  it.each([
    ["123", 123],
    ["#42", 42],
    [" 7 ", 7],
  ])("%j → %d", (search, expected) => {
    expect(orderNumberOf(search)).toBe(expected);
  });

  it.each(["", "abc", "12a", "#", "1234567890123456", "-1", "1.5"])("%j → null", (search) => {
    expect(orderNumberOf(search)).toBeNull();
  });
});
