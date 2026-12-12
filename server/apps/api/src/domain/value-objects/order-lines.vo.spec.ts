import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeOrderItem } from "@test/factories/make-order-item";
import { money, quantity } from "@test/helpers/value-objects";
import { OrderLines } from "./order-lines.vo";
import {
  DuplicateOrderItemError,
  EmptyOrderError,
} from "../errors/order.errors";

const item = (
  productId: string,
  cents: number,
  qty: number,
  id = `item-${productId}`,
) =>
  makeOrderItem(
    { productId, unitPrice: money(cents), quantity: quantity(qty) },
    id,
  );

describe("OrderLines", () => {
  describe("of", () => {
    it("aceita itens de produtos diferentes, na ordem recebida", () => {
      const lines = expectRight(
        OrderLines.of([item("p1", 100, 1), item("p2", 200, 1)]),
      );
      expect(lines.items.map((i) => i.productId)).toEqual(["p1", "p2"]);
    });

    it("retorna EmptyOrderError sem itens", () => {
      expect(expectLeft(OrderLines.of([]))).toBeInstanceOf(EmptyOrderError);
    });

    it("retorna DuplicateOrderItemError com produto repetido", () => {
      const error = expectLeft(
        OrderLines.of([
          item("p1", 100, 1, "item-a"),
          item("p2", 100, 1, "item-b"),
          item("p1", 200, 3, "item-c"),
        ]),
      );
      expect(error).toBeInstanceOf(DuplicateOrderItemError);
      expect(error.message).toContain("p1");
    });

    it("não é afetado por mudanças no array recebido", () => {
      const items = [item("p1", 100, 1)];
      const lines = expectRight(OrderLines.of(items));
      items.push(item("p2", 100, 1));

      expect(lines.items).toHaveLength(1);
    });

    it("expõe os itens como somente leitura", () => {
      const lines = expectRight(OrderLines.of([item("p1", 100, 1)]));
      expect(Object.isFrozen(lines.items)).toBe(true);
    });
  });

  describe("restore", () => {
    it("reconstrói sem validar", () => {
      expect(OrderLines.restore([]).items).toEqual([]);
    });
  });

  describe("total", () => {
    it("soma os subtotais dos itens", () => {
      const lines = expectRight(
        OrderLines.of([item("p1", 4990, 2), item("p2", 1000, 1)]),
      );
      expect(lines.total.cents).toBe(10980);
    });

    it("é zero para linhas restauradas vazias", () => {
      expect(OrderLines.restore([]).total.cents).toBe(0);
    });
  });
});
