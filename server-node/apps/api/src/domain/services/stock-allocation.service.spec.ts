import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { makeStockItem } from "@test/factories/make-stock-item";
import { quantity } from "@test/helpers/value-objects";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import {
  InsufficientStockError,
  InvalidStockOperationError,
} from "@/domain/errors/stock.errors";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";
import { StockAllocationService } from "./stock-allocation.service";

const NOW = new Date("2026-01-01T10:00:00Z");
const service = new StockAllocationService();

// Pedido: 2 de p1 + 3 de p2
const order = () =>
  makeOrder({
    lines: makeOrderLines([
      makeOrderItem({ productId: "p1", quantity: quantity(2) }, "item-p1"),
      makeOrderItem({ productId: "p2", quantity: quantity(3) }, "item-p2"),
    ]),
  });

const stock = (productId: string, onHand: number, reserved = 0) =>
  makeStockItem(
    {
      onHand: StockLevel.restore(onHand),
      reserved: StockLevel.restore(reserved),
    },
    productId,
  );

const levels = (items: StockItem[]) =>
  items.map((s) => ({
    productId: s.productId,
    onHand: s.onHand.value,
    reserved: s.reserved.value,
  }));

describe("StockAllocationService", () => {
  describe("reserve", () => {
    it("reserva todos os itens do pedido e registra os movimentos", () => {
      const items = [stock("p1", 10), stock("p2", 10)];
      expectRight(service.reserve(order(), items, NOW));

      expect(levels(items)).toEqual([
        { productId: "p1", onHand: 10, reserved: 2 },
        { productId: "p2", onHand: 10, reserved: 3 },
      ]);
      expect(items.flatMap((s) => s.pullMovements())).toEqual([
        expect.objectContaining({
          type: StockMovementEnum.Reserve,
          quantity: 2,
          orderId: "order-1",
        }),
        expect.objectContaining({
          type: StockMovementEnum.Reserve,
          quantity: 3,
          orderId: "order-1",
        }),
      ]);
    });

    it("reserva exatamente todo o disponível", () => {
      const items = [stock("p1", 4, 2), stock("p2", 3)];
      expectRight(service.reserve(order(), items, NOW));
      expect(items.map((s) => s.available.value)).toEqual([0, 0]);
    });

    it("falha sem alterar nenhum item quando o último não tem saldo", () => {
      const items = [stock("p1", 10), stock("p2", 2)];
      const before = levels(items);

      const error = expectLeft(service.reserve(order(), items, NOW));
      expect(error).toBeInstanceOf(InsufficientStockError);
      expect(error).toMatchObject({
        productId: "p2",
        requested: 3,
        available: 2,
      });
      expect(levels(items)).toEqual(before);
      expect(items.flatMap((s) => s.pullMovements())).toEqual([]);
    });

    it("trata produto sem registro de estoque como saldo zero", () => {
      const items = [stock("p1", 10)];

      const error = expectLeft(service.reserve(order(), items, NOW));
      expect(error).toMatchObject({ productId: "p2", available: 0 });
      expect(items[0]?.reserved.value).toBe(0);
    });
  });

  describe("release", () => {
    it("devolve as reservas do pedido ao disponível", () => {
      const items = [stock("p1", 10, 2), stock("p2", 10, 3)];
      expectRight(service.release(order(), items, NOW));

      expect(items.map((s) => s.reserved.value)).toEqual([0, 0]);
      expect(
        items.flatMap((s) => s.pullMovements()).map((m) => m.type),
      ).toEqual([StockMovementEnum.Release, StockMovementEnum.Release]);
    });

    it("falha sem alterar nada quando um item não tem reserva suficiente", () => {
      const items = [stock("p1", 10, 2), stock("p2", 10, 1)];
      const before = levels(items);

      const error = expectLeft(service.release(order(), items, NOW));
      expect(error).toBeInstanceOf(InvalidStockOperationError);
      expect(levels(items)).toEqual(before);
      expect(items.flatMap((s) => s.pullMovements())).toEqual([]);
    });

    it("falha quando falta o estoque de um produto do pedido", () => {
      const items = [stock("p1", 10, 2)];

      const error = expectLeft(service.release(order(), items, NOW));
      expect(error).toBeInstanceOf(InvalidStockOperationError);
      expect(items[0]?.reserved.value).toBe(2);
    });
  });

  describe("commit", () => {
    it("transforma as reservas em saída física", () => {
      const items = [stock("p1", 10, 2), stock("p2", 10, 3)];
      expectRight(service.commit(order(), items, NOW));

      expect(levels(items)).toEqual([
        { productId: "p1", onHand: 8, reserved: 0 },
        { productId: "p2", onHand: 7, reserved: 0 },
      ]);
      expect(
        items.flatMap((s) => s.pullMovements()).map((m) => m.type),
      ).toEqual([StockMovementEnum.Commit, StockMovementEnum.Commit]);
    });

    it("falha sem alterar nada quando um item não tem reserva suficiente", () => {
      const items = [stock("p1", 10, 0), stock("p2", 10, 3)];
      const before = levels(items);

      const error = expectLeft(service.commit(order(), items, NOW));
      expect(error).toBeInstanceOf(InvalidStockOperationError);
      expect(levels(items)).toEqual(before);
      expect(items.flatMap((s) => s.pullMovements())).toEqual([]);
    });
  });
});
