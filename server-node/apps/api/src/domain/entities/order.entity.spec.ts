import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import { cardLast4, money, quantity } from "@test/helpers/value-objects";
import { Order, type OrderProps } from "./order.entity";
import type { OrderItem } from "./order-item.entity";
import { type OrderStatus, OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError } from "@/domain/errors/order.errors";
import { InvalidValueError } from "@/domain/errors/shared.errors";
import {
  OrderCreated,
  OrderDelivered,
  OrderDeliveryFailed,
  OrderPaid,
  OrderPaymentFailed,
  OrderRefunded,
  OrderShipped,
} from "@/domain/events/order.events";

const T0 = new Date("2026-01-01T10:00:00Z");
const T1 = new Date("2026-01-01T11:00:00Z");
const T2 = new Date("2026-01-02T10:00:00Z");
const T3 = new Date("2026-01-05T10:00:00Z");
const T4 = new Date("2026-01-06T10:00:00Z");

// p1: 2 × R$ 49,90 + p2: 1 × R$ 10,00 = R$ 109,80
const defaultItems = () => [
  makeOrderItem(
    { productId: "p1", unitPrice: money(4990), quantity: quantity(2) },
    "item-p1",
  ),
  makeOrderItem(
    { productId: "p2", unitPrice: money(1000), quantity: quantity(1) },
    "item-p2",
  ),
];

const placeOrder = (items: OrderItem[] = defaultItems()): Order =>
  Order.place("order-1", {
    userId: "user-1",
    cardLast4: cardLast4("0002"),
    lines: makeOrderLines(items),
    now: T0,
  });

/** Pedido restaurado direto em um status, sem eventos pendentes. */
const orderIn = (status: OrderStatus, overrides: Partial<OrderProps> = {}) =>
  makeOrder({
    status,
    lines: makeOrderLines(defaultItems()),
    placedAt: T0,
    ...overrides,
  });

/** Lê tudo que o mapper de persistência vai precisar. */
const stateOf = (order: Order) => ({
  status: order.status,
  paymentReference: order.paymentReference,
  refundReference: order.refundReference,
  failureReason: order.failureReason,
  placedAt: order.placedAt,
  paidAt: order.paidAt,
  failedAt: order.failedAt,
  shippedAt: order.shippedAt,
  deliveredAt: order.deliveredAt,
  deliveryFailedAt: order.deliveryFailedAt,
  refundedAt: order.refundedAt,
  version: order.version,
});

describe("Order", () => {
  describe("place", () => {
    it("cria o pedido pendente com os itens", () => {
      const order = placeOrder();

      expect(order.id).toBe("order-1");
      expect(order.userId).toBe("user-1");
      expect(order.cardLast4.value).toBe("0002");
      expect(order.items.map((i) => i.productId)).toEqual(["p1", "p2"]);
      expect(stateOf(order)).toEqual({
        status: OrderStatusEnum.Pending,
        paymentReference: null,
        refundReference: null,
        failureReason: null,
        placedAt: T0,
        paidAt: null,
        failedAt: null,
        shippedAt: null,
        deliveredAt: null,
        deliveryFailedAt: null,
        refundedAt: null,
        version: 0,
      });
    });

    it("registra OrderCreated com o resumo do pedido", () => {
      const events = placeOrder().pullEvents();

      expect(events).toHaveLength(1);
      const event = events[0] as OrderCreated;
      expect(event).toBeInstanceOf(OrderCreated);
      expect(event.name).toBe("order.created");
      expect(event.aggregateId).toBe("order-1");
      expect(event.occurredAt).toBe(T0);
      expect(event.payload).toEqual({
        userId: "user-1",
        cardLast4: "0002",
        totalCents: 4990 * 2 + 1000,
        items: [
          { productId: "p1", quantity: 2, unitPriceCents: 4990 },
          { productId: "p2", quantity: 1, unitPriceCents: 1000 },
        ],
      });
    });
  });

  describe("total", () => {
    it("soma os subtotais dos itens", () => {
      expect(placeOrder().total.cents).toBe(10980);
    });

    it("é calculado também em pedidos restaurados", () => {
      expect(orderIn(OrderStatusEnum.Paid).total.cents).toBe(10980);
    });
  });

  describe("restore", () => {
    it("reconstitui o estado sem registrar eventos", () => {
      const order = orderIn(OrderStatusEnum.Paid, {
        paymentReference: "pay-9",
        paidAt: T1,
        version: 3,
      });

      expect(stateOf(order)).toMatchObject({
        status: OrderStatusEnum.Paid,
        paymentReference: "pay-9",
        paidAt: T1,
        version: 3,
      });
      expect(order.pullEvents()).toEqual([]);
    });
  });

  describe("markPaid", () => {
    it("marca como pago, guarda referência e data, e registra OrderPaid", () => {
      const order = orderIn(OrderStatusEnum.Pending);
      expectRight(order.markPaid("  pay-123 ", T1));

      expect(order.status).toBe(OrderStatusEnum.Paid);
      expect(order.paymentReference).toBe("pay-123");
      expect(order.paidAt).toBe(T1);

      const [event] = order.pullEvents();
      expect(event).toBeInstanceOf(OrderPaid);
      expect(event?.occurredAt).toBe(T1);
      expect((event as OrderPaid).payload).toEqual({
        userId: "user-1",
        paymentReference: "pay-123",
        paidAt: T1.toISOString(),
        items: [
          { productId: "p1", quantity: 2 },
          { productId: "p2", quantity: 1 },
        ],
      });
    });

    it.each(["", "   "])(
      "rejeita referência vazia (%j) sem alterar o pedido",
      (ref) => {
        const order = orderIn(OrderStatusEnum.Pending);
        const before = stateOf(order);

        const error = expectLeft(order.markPaid(ref, T1));
        expect(error).toBeInstanceOf(InvalidValueError);
        expect(error).toMatchObject({ field: "Order.paymentReference" });
        expect(stateOf(order)).toEqual(before);
        expect(order.pullEvents()).toEqual([]);
      },
    );
  });

  describe("markPaymentFailed", () => {
    it("marca como falha, guarda motivo e data, e registra OrderPaymentFailed", () => {
      const order = orderIn(OrderStatusEnum.Pending);
      expectRight(order.markPaymentFailed(" cartão recusado ", T1));

      expect(order.status).toBe(OrderStatusEnum.PaymentFailed);
      expect(order.failureReason).toBe("cartão recusado");
      expect(order.failedAt).toBe(T1);

      const [event] = order.pullEvents();
      expect(event).toBeInstanceOf(OrderPaymentFailed);
      expect((event as OrderPaymentFailed).payload).toEqual({
        reason: "cartão recusado",
        failedAt: T1.toISOString(),
      });
    });

    it("rejeita motivo vazio sem alterar o pedido", () => {
      const order = orderIn(OrderStatusEnum.Pending);
      const before = stateOf(order);

      const error = expectLeft(order.markPaymentFailed("  ", T1));
      expect(error).toMatchObject({ field: "Order.failureReason" });
      expect(stateOf(order)).toEqual(before);
      expect(order.pullEvents()).toEqual([]);
      expect(order.pullStatusChanges()).toEqual([]);
    });
  });

  describe("ship", () => {
    it("marca como enviado, guarda a data e registra OrderShipped", () => {
      const order = orderIn(OrderStatusEnum.Paid);
      expectRight(order.ship(T2));

      expect(order.status).toBe(OrderStatusEnum.Shipped);
      expect(order.shippedAt).toBe(T2);

      const [event] = order.pullEvents();
      expect(event).toBeInstanceOf(OrderShipped);
      expect(event?.occurredAt).toBe(T2);
      expect((event as OrderShipped).payload).toEqual({
        userId: "user-1",
        shippedAt: T2.toISOString(),
      });
    });
  });

  describe("deliver", () => {
    it("marca como entregue, guarda a data e registra OrderDelivered", () => {
      const order = orderIn(OrderStatusEnum.Shipped);
      expectRight(order.deliver(T3));

      expect(order.status).toBe(OrderStatusEnum.Delivered);
      expect(order.deliveredAt).toBe(T3);

      const [event] = order.pullEvents();
      expect(event).toBeInstanceOf(OrderDelivered);
      expect((event as OrderDelivered).payload).toEqual({
        deliveredAt: T3.toISOString(),
      });
    });
  });

  describe("markDeliveryFailed", () => {
    it("marca a falha na entrega, guarda motivo e data, e registra OrderDeliveryFailed", () => {
      const order = orderIn(OrderStatusEnum.Shipped);
      expectRight(order.markDeliveryFailed(" endereço não encontrado ", T3));

      expect(order.status).toBe(OrderStatusEnum.DeliveryFailed);
      expect(order.failureReason).toBe("endereço não encontrado");
      expect(order.deliveryFailedAt).toBe(T3);

      const [event] = order.pullEvents();
      expect(event).toBeInstanceOf(OrderDeliveryFailed);
      expect(event?.name).toBe("order.delivery_failed");
      expect((event as OrderDeliveryFailed).payload).toEqual({
        reason: "endereço não encontrado",
        deliveryFailedAt: T3.toISOString(),
      });
    });

    it("rejeita motivo vazio sem alterar o pedido", () => {
      const order = orderIn(OrderStatusEnum.Shipped);
      const before = stateOf(order);

      const error = expectLeft(order.markDeliveryFailed("  ", T3));
      expect(error).toMatchObject({ field: "Order.failureReason" });
      expect(stateOf(order)).toEqual(before);
      expect(order.pullEvents()).toEqual([]);
      expect(order.pullStatusChanges()).toEqual([]);
    });
  });

  describe("markRefunded", () => {
    it("marca como estornado, guarda referência e data, e registra OrderRefunded", () => {
      const order = orderIn(OrderStatusEnum.DeliveryFailed);
      expectRight(order.markRefunded(" ref-77 ", T4));

      expect(order.status).toBe(OrderStatusEnum.Refunded);
      expect(order.refundReference).toBe("ref-77");
      expect(order.refundedAt).toBe(T4);

      const [event] = order.pullEvents();
      expect(event).toBeInstanceOf(OrderRefunded);
      expect(event?.name).toBe("order.refunded");
      expect((event as OrderRefunded).payload).toEqual({
        refundReference: "ref-77",
        refundedAt: T4.toISOString(),
      });
    });

    it("rejeita referência vazia sem alterar o pedido", () => {
      const order = orderIn(OrderStatusEnum.DeliveryFailed);
      const before = stateOf(order);

      const error = expectLeft(order.markRefunded("", T4));
      expect(error).toMatchObject({ field: "Order.refundReference" });
      expect(stateOf(order)).toEqual(before);
      expect(order.pullEvents()).toEqual([]);
      expect(order.pullStatusChanges()).toEqual([]);
    });
  });

  describe("transições inválidas", () => {
    const actions = {
      markPaid: (o: Order) => o.markPaid("pay-x", T3),
      markPaymentFailed: (o: Order) => o.markPaymentFailed("x", T3),
      ship: (o: Order) => o.ship(T3),
      deliver: (o: Order) => o.deliver(T3),
      markDeliveryFailed: (o: Order) => o.markDeliveryFailed("x", T3),
      markRefunded: (o: Order) => o.markRefunded("ref-x", T3),
    } as const;

    it.each<[OrderStatus, keyof typeof actions]>([
      [OrderStatusEnum.Pending, "ship"],
      [OrderStatusEnum.Pending, "deliver"],
      [OrderStatusEnum.Paid, "markPaid"],
      [OrderStatusEnum.Paid, "markPaymentFailed"],
      [OrderStatusEnum.Paid, "deliver"],
      [OrderStatusEnum.Shipped, "markPaid"],
      [OrderStatusEnum.Shipped, "ship"],
      [OrderStatusEnum.PaymentFailed, "markPaid"],
      [OrderStatusEnum.PaymentFailed, "ship"],
      [OrderStatusEnum.Delivered, "ship"],
      [OrderStatusEnum.Delivered, "deliver"],
      [OrderStatusEnum.Delivered, "markDeliveryFailed"],
      [OrderStatusEnum.Pending, "markDeliveryFailed"],
      [OrderStatusEnum.Paid, "markDeliveryFailed"],
      [OrderStatusEnum.Shipped, "markRefunded"],
      [OrderStatusEnum.PaymentFailed, "markRefunded"],
      [OrderStatusEnum.DeliveryFailed, "deliver"],
      [OrderStatusEnum.DeliveryFailed, "markDeliveryFailed"],
      [OrderStatusEnum.Refunded, "markRefunded"],
      [OrderStatusEnum.Refunded, "ship"],
    ])("%s: %s retorna left e não altera o pedido", (status, action) => {
      const order = orderIn(status);
      const before = stateOf(order);

      const error = expectLeft(actions[action](order));
      expect(error).toBeInstanceOf(InvalidOrderTransitionError);
      expect(stateOf(order)).toEqual(before);
      expect(order.pullEvents()).toEqual([]);
      expect(order.pullStatusChanges()).toEqual([]);
    });
  });

  describe("fluxo completo", () => {
    it("place → markPaid → ship → deliver", () => {
      const order = placeOrder();
      expectRight(order.markPaid("pay-1", T1));
      expectRight(order.ship(T2));
      expectRight(order.deliver(T3));

      expect(order.pullEvents().map((e) => e.name)).toEqual([
        "order.created",
        "order.paid",
        "order.shipped",
        "order.delivered",
      ]);
      expect(stateOf(order)).toMatchObject({
        status: OrderStatusEnum.Delivered,
        paidAt: T1,
        shippedAt: T2,
        deliveredAt: T3,
      });
    });

    it("place → markPaid → ship → markDeliveryFailed → markRefunded", () => {
      const order = placeOrder();
      expectRight(order.markPaid("pay-1", T1));
      expectRight(order.ship(T2));
      expectRight(order.markDeliveryFailed("extraviado", T3));
      expectRight(order.markRefunded("ref-1", T4));

      expect(order.pullEvents().map((e) => e.name)).toEqual([
        "order.created",
        "order.paid",
        "order.shipped",
        "order.delivery_failed",
        "order.refunded",
      ]);
      expect(stateOf(order)).toMatchObject({
        status: OrderStatusEnum.Refunded,
        paymentReference: "pay-1",
        refundReference: "ref-1",
        failureReason: "extraviado",
        deliveryFailedAt: T3,
        refundedAt: T4,
      });
    });
  });

  describe("histórico de status (pullStatusChanges)", () => {
    it("place registra PENDING na hora do checkout", () => {
      expect(placeOrder().pullStatusChanges()).toEqual([
        { status: OrderStatusEnum.Pending, reason: null, occurredAt: T0 },
      ]);
    });

    it("cada transição registra o status e a hora do fato; as falhas, o motivo", () => {
      const order = placeOrder();
      expectRight(order.markPaid("pay-1", T1));
      expectRight(order.ship(T2));
      expectRight(order.markDeliveryFailed("  extraviado  ", T3));
      expectRight(order.markRefunded("ref-1", T4));

      expect(order.pullStatusChanges()).toEqual([
        { status: OrderStatusEnum.Pending, reason: null, occurredAt: T0 },
        { status: OrderStatusEnum.Paid, reason: null, occurredAt: T1 },
        { status: OrderStatusEnum.Shipped, reason: null, occurredAt: T2 },
        { status: OrderStatusEnum.DeliveryFailed, reason: "extraviado", occurredAt: T3 },
        { status: OrderStatusEnum.Refunded, reason: null, occurredAt: T4 },
      ]);
    });

    it("markPaymentFailed registra o motivo", () => {
      const order = orderIn(OrderStatusEnum.Pending);
      expectRight(order.markPaymentFailed("Recusado: sem saldo", T1));

      expect(order.pullStatusChanges()).toEqual([
        { status: OrderStatusEnum.PaymentFailed, reason: "Recusado: sem saldo", occurredAt: T1 },
      ]);
    });

    it("pull esvazia: a segunda chamada não devolve nada", () => {
      const order = placeOrder();
      order.pullStatusChanges();

      expect(order.pullStatusChanges()).toEqual([]);
    });

    it("restore não registra histórico (ele já está no banco)", () => {
      expect(orderIn(OrderStatusEnum.Shipped).pullStatusChanges()).toEqual([]);
    });
  });
});
