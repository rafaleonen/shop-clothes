import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { CategoryName } from "./category-name.vo";
import { ProductName } from "./product-name.vo";

describe("CategoryName", () => {
  it("aceita um nome e remove espaços nas pontas", () => {
    expect(expectRight(CategoryName.of("  Camisetas ")).value).toBe(
      "Camisetas",
    );
  });

  it("rejeita nome vazio", () => {
    expect(expectLeft(CategoryName.of("   "))).toMatchObject({
      field: "CategoryName",
      code: "invalid_value",
    });
  });

  it("não é igual a um ProductName com o mesmo texto", () => {
    const category = expectRight(CategoryName.of("Camisetas"));
    const product = expectRight(ProductName.of("Camisetas"));
    expect(category.equals(product)).toBe(false);
  });
});
