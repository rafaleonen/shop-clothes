import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeStockItem } from "@test/factories/make-stock-item";
import { StockItem } from "./stock-item.entity";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { StockLevel } from "@/domain/value-objects/stock-level.vo";
import { StockMovementEnum } from "@/domain/enums/stock.enums";
import {
  InsufficientStockError,
  InvalidStockOperationError,
} from "@/domain/errors/stock.errors";

const T0 = new Date("2026-01-01T10:00:00Z");
const T1 = new Date("2026-01-01T11:00:00Z");

const qty = (value: number): Quantity => expectRight(Quantity.of(value));

/** Estoque com `onHand` físico e `reserved` já reservado, sem movimentos pendentes. */
const stock = (onHand: number, reserved = 0): StockItem =>
  makeStockItem(
    {
      onHand: StockLevel.restore(onHand),
      reserved: StockLevel.restore(reserved),
      version: 3,
    },
    "prod-1",
  );

const snapshot = (item: StockItem) => ({
  onHand: item.onHand.value,
  reserved: item.reserved.value,
  available: item.available.value,
});

describe("StockItem", () => {
  describe("create", () => {
    it("começa com o saldo inicial, nada reservado e versão 0", () => {
      const item = StockItem.create("prod-1", {
        productId: "prod-1",
        initialOnHand: StockLevel.restore(10),
      });

      expect(item.id).toBe("prod-1");
      expect(item.productId).toBe("prod-1");
      expect(snapshot(item)).toEqual({
        onHand: 10,
        reserved: 0,
        available: 10,
      });
      expect(item.version).toBe(0);
      expect(item.pullMovements()).toEqual([]);
    });

    it("aceita estoque inicial zero", () => {
      const item = StockItem.create("prod-1", {
        productId: "prod-1",
        initialOnHand: StockLevel.zero(),
      });
      expect(snapshot(item)).toEqual({ onHand: 0, reserved: 0, available: 0 });
    });
  });

  describe("restore", () => {
    it("reconstitui os saldos e a versão", () => {
      const item = stock(10, 4);
      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 4, available: 6 });
      expect(item.version).toBe(3);
    });
  });

  describe("reserve", () => {
    it("aumenta o reservado e diminui o disponível", () => {
      const item = stock(10);
      expectRight(item.reserve("order-1", qty(3), T1));

      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 3, available: 7 });
      expect(item.pullMovements()).toEqual([
        {
          productId: "prod-1",
          type: StockMovementEnum.Reserve,
          quantity: 3,
          orderId: "order-1",
          occurredAt: T1,
        },
      ]);
    });

    it("permite reservar exatamente todo o disponível", () => {
      const item = stock(10, 4);
      expectRight(item.reserve("order-1", qty(6), T1));
      expect(snapshot(item)).toEqual({
        onHand: 10,
        reserved: 10,
        available: 0,
      });
    });

    it("retorna InsufficientStockError se não houver disponível", () => {
      const item = stock(10, 4);
      const error = expectLeft(item.reserve("order-1", qty(7), T1));

      expect(error).toBeInstanceOf(InsufficientStockError);
      expect(error).toMatchObject({
        productId: "prod-1",
        requested: 7,
        available: 6,
      });
    });

    it("não altera nada quando falha", () => {
      const item = stock(10, 4);
      item.reserve("order-1", qty(7), T1);

      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 4, available: 6 });
      expect(item.pullMovements()).toEqual([]);
    });
  });

  describe("release", () => {
    it("diminui o reservado e devolve ao disponível", () => {
      const item = stock(10, 4);
      expectRight(item.release("order-1", qty(3), T1));

      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 1, available: 9 });
      expect(item.pullMovements()).toMatchObject([
        { type: StockMovementEnum.Release, quantity: 3, orderId: "order-1" },
      ]);
    });

    it("permite liberar todo o reservado", () => {
      const item = stock(10, 4);
      expectRight(item.release("order-1", qty(4), T1));
      expect(item.reserved.value).toBe(0);
    });

    it("retorna InvalidStockOperationError ao liberar mais que o reservado", () => {
      const item = stock(10, 4);
      const error = expectLeft(item.release("order-1", qty(5), T1));

      expect(error).toBeInstanceOf(InvalidStockOperationError);
      expect(error.message).toBe(
        "Não é possível liberar 5: há apenas 4 reservado(s)",
      );
      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 4, available: 6 });
      expect(item.pullMovements()).toEqual([]);
    });
  });

  describe("commit", () => {
    it("tira do reservado e do físico; o disponível não muda", () => {
      const item = stock(10, 4);
      expectRight(item.commit("order-1", qty(3), T1));

      expect(snapshot(item)).toEqual({ onHand: 7, reserved: 1, available: 6 });
      expect(item.pullMovements()).toMatchObject([
        { type: StockMovementEnum.Commit, quantity: 3, orderId: "order-1" },
      ]);
    });

    it("permite vender a última unidade (estoque chega a zero)", () => {
      const item = stock(1, 1);
      expectRight(item.commit("order-1", qty(1), T1));
      expect(snapshot(item)).toEqual({ onHand: 0, reserved: 0, available: 0 });
    });

    it("retorna InvalidStockOperationError ao confirmar mais que o reservado", () => {
      const item = stock(10, 4);
      const error = expectLeft(item.commit("order-1", qty(5), T1));

      expect(error).toBeInstanceOf(InvalidStockOperationError);
      expect(error.message).toBe(
        "Não é possível confirmar 5: há apenas 4 reservado(s)",
      );
      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 4, available: 6 });
      expect(item.pullMovements()).toEqual([]);
    });
  });

  describe("restock", () => {
    it("aumenta o físico e registra RESTOCK positivo sem pedido", () => {
      const item = stock(10, 4);
      item.restock(qty(5), T1);

      expect(snapshot(item)).toEqual({
        onHand: 15,
        reserved: 4,
        available: 11,
      });
      expect(item.pullMovements()).toEqual([
        {
          productId: "prod-1",
          type: StockMovementEnum.Adjust,
          quantity: 5,
          orderId: null,
          occurredAt: T1,
        },
      ]);
    });

    it("funciona a partir de estoque zero", () => {
      const item = stock(0);
      item.restock(qty(2), T1);
      expect(item.onHand.value).toBe(2);
    });
  });

  describe("writeOff", () => {
    it("diminui o físico e registra ADJUST negativo sem pedido", () => {
      const item = stock(10, 4);
      expectRight(item.writeOff(qty(2), T1));

      expect(snapshot(item)).toEqual({ onHand: 8, reserved: 4, available: 4 });
      expect(item.pullMovements()).toEqual([
        {
          productId: "prod-1",
          type: StockMovementEnum.Adjust,
          quantity: -2,
          orderId: null,
          occurredAt: T1,
        },
      ]);
    });

    it("permite baixar todo o disponível", () => {
      const item = stock(10, 4);
      expectRight(item.writeOff(qty(6), T1));
      expect(snapshot(item)).toEqual({ onHand: 4, reserved: 4, available: 0 });
    });

    it("não deixa baixar o que já está reservado", () => {
      const item = stock(10, 4);
      const error = expectLeft(item.writeOff(qty(7), T1));

      expect(error).toBeInstanceOf(InsufficientStockError);
      expect(error).toMatchObject({ requested: 7, available: 6 });
      expect(snapshot(item)).toEqual({ onHand: 10, reserved: 4, available: 6 });
      expect(item.pullMovements()).toEqual([]);
    });
  });

  describe("pullMovements", () => {
    it("devolve os movimentos na ordem e esvazia a fila", () => {
      const item = stock(10);
      item.reserve("order-1", qty(3), T0);
      item.commit("order-1", qty(3), T1);
      item.restock(qty(1), T1);

      expect(item.pullMovements().map((m) => [m.type, m.quantity])).toEqual([
        [StockMovementEnum.Reserve, 3],
        [StockMovementEnum.Commit, 3],
        [StockMovementEnum.Adjust, 1],
      ]);
      expect(item.pullMovements()).toEqual([]);
    });
  });

  describe("fluxo completo", () => {
    it("reserva → pagamento recusado → nova reserva → pagamento aprovado", () => {
      const item = stock(5);

      expectRight(item.reserve("order-1", qty(5), T0));
      expectLeft(item.reserve("order-2", qty(1), T0)); // esgotado

      expectRight(item.release("order-1", qty(5), T1)); // pagamento recusado
      expectRight(item.reserve("order-2", qty(2), T1));
      expectRight(item.commit("order-2", qty(2), T1)); // pago

      expect(snapshot(item)).toEqual({ onHand: 3, reserved: 0, available: 3 });
    });
  });
});
