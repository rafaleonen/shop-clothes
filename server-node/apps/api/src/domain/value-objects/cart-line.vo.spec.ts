import { describe, expect, it } from "vitest";
import { quantity } from "@test/helpers/value-objects";
import { CartLine } from "./cart-line.vo";

describe("CartLine", () => {
  it("guarda produto e quantidade", () => {
    const line = CartLine.create("p1", quantity(2));
    expect(line.productId).toBe("p1");
    expect(line.quantity.value).toBe(2);
  });

  it("withQuantity devolve uma nova linha sem alterar a original", () => {
    const line = CartLine.create("p1", quantity(2));
    const changed = line.withQuantity(quantity(5));

    expect(changed.quantity.value).toBe(5);
    expect(changed.productId).toBe("p1");
    expect(line.quantity.value).toBe(2);
  });

  it("é igual quando produto e quantidade são iguais", () => {
    expect(
      CartLine.create("p1", quantity(2)).equals(
        CartLine.create("p1", quantity(2)),
      ),
    ).toBe(true);
    expect(
      CartLine.create("p1", quantity(2)).equals(
        CartLine.create("p1", quantity(3)),
      ),
    ).toBe(false);
  });
});
