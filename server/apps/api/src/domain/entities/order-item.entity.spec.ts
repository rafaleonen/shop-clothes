import { describe, expect, it } from "vitest";
import { makeOrderItem } from "@test/factories/make-order-item";
import { money, productName, quantity, sku } from "@test/helpers/value-objects";
import { OrderItem } from "./order-item.entity";

describe("OrderItem", () => {
  describe("create", () => {
    it("cria o item com os dados informados", () => {
      const props = {
        productId: "product-1",
        productName: productName("Camiseta Básica"),
        sku: sku("CAM-001"),
        unitPrice: money(4990),
        quantity: quantity(2),
      };
      const item = OrderItem.create("order-item-1", props);

      expect(item.id).toBe("order-item-1");
      expect(item.productId).toBe("product-1");
      expect(item.productName).toBe(props.productName);
      expect(item.sku).toBe(props.sku);
      expect(item.unitPrice).toBe(props.unitPrice);
      expect(item.quantity).toBe(props.quantity);
    });
  });

  describe("restore", () => {
    it("reconstrói com o id e os dados informados", () => {
      const item = makeOrderItem({}, "order-item-9");

      expect(item.id).toBe("order-item-9");
      expect(item.productName.value).toBe("Camiseta Básica");
    });
  });

  describe("subtotal", () => {
    it.each([
      [4990, 1, 4990],
      [4990, 2, 9980],
      [1, 3, 3],
      [0, 5, 0],
    ])("%i centavos × %i = %i", (cents, qty, expected) => {
      const item = makeOrderItem({
        unitPrice: money(cents),
        quantity: quantity(qty),
      });
      expect(item.subtotal.cents).toBe(expected);
    });
  });

  describe("equals", () => {
    it("é igual quando o id é o mesmo, mesmo com outros dados", () => {
      const a = makeOrderItem({}, "order-item-1");
      const b = makeOrderItem(
        { productName: productName("Outro"), quantity: quantity(9) },
        "order-item-1",
      );
      expect(a.equals(b)).toBe(true);
    });

    it("é diferente quando o id difere", () => {
      const a = makeOrderItem({}, "order-item-1");
      const b = makeOrderItem({}, "order-item-2");
      expect(a.equals(b)).toBe(false);
    });

    it("é diferente de undefined", () => {
      expect(makeOrderItem().equals(undefined)).toBe(false);
    });
  });
});
