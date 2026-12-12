import { describe, expect, it } from "vitest";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import { makeStockItem } from "@test/factories/make-stock-item";
import { expectRight } from "@test/helpers/either";
import { quantity, stockLevel } from "@test/helpers/value-objects";
import { StockMapper } from "./stock.mapper";

const row = { productId: "product-1", onHand: 10, reserved: 3, version: 4 };

describe("StockMapper", () => {
  describe("toDomain", () => {
    it("usa o productId como id do StockItem", () => {
      const stockItem = StockMapper.toDomain(row);

      expect(stockItem.id).toBe("product-1");
      expect(stockItem.productId).toBe("product-1");
      expect(stockItem.onHand.value).toBe(10);
      expect(stockItem.reserved.value).toBe(3);
      expect(stockItem.available.value).toBe(7);
      expect(stockItem.version).toBe(4);
    });

    it("nasce sem movimentos pendentes", () => {
      expect(StockMapper.toDomain(row).pullMovements()).toEqual([]);
    });
  });

  describe("toPersistence", () => {
    it("converte o saldo na linha", () => {
      const stockItem = makeStockItem(
        { onHand: stockLevel(20), reserved: stockLevel(5), version: 2 },
        "product-2",
      );

      expect(StockMapper.toPersistence(stockItem)).toEqual({
        productId: "product-2",
        onHand: 20,
        reserved: 5,
        version: 2,
      });
    });

    it("ida e volta preserva a linha", () => {
      expect(StockMapper.toPersistence(StockMapper.toDomain(row))).toEqual(row);
    });
  });

  describe("toPersistenceMovements", () => {
    it("converte os movimentos em linhas, sem id (identity do banco)", () => {
      const stockItem = makeStockItem({ onHand: stockLevel(10) }, "product-1");
      expectRight(
        stockItem.reserve(
          "order-1",
          quantity(2),
          new Date("2026-01-01T10:00:00Z"),
        ),
      );
      stockItem.restock(quantity(5), new Date("2026-01-01T11:00:00Z"));
      expectRight(
        stockItem.writeOff(quantity(1), new Date("2026-01-01T12:00:00Z")),
      );

      const rows = StockMapper.toPersistenceMovements(
        stockItem.pullMovements(),
      );

      expect(rows).toEqual([
        {
          productId: "product-1",
          type: StockMovementEnum.Reserve,
          quantity: 2,
          orderId: "order-1",
          occurredAt: "2026-01-01T10:00:00.000Z",
        },
        {
          productId: "product-1",
          type: StockMovementEnum.Adjust,
          quantity: 5,
          orderId: null,
          occurredAt: "2026-01-01T11:00:00.000Z",
        },
        {
          productId: "product-1",
          type: StockMovementEnum.Adjust,
          quantity: -1,
          orderId: null,
          occurredAt: "2026-01-01T12:00:00.000Z",
        },
      ]);
      expect(rows.every((r) => !("id" in r))).toBe(true);
    });

    it("lista vazia vira lista vazia", () => {
      expect(StockMapper.toPersistenceMovements([])).toEqual([]);
    });
  });
});
