import { describe, expect, it } from "vitest";
import {
  type OrderStatus,
  OrderStatusEnum,
  canTransition,
} from "./order.enums";

const ALL = Object.values(OrderStatusEnum) as OrderStatus[];

// Única fonte da verdade do teste: o que é permitido. Todo o resto é proibido.
const ALLOWED: readonly [OrderStatus, OrderStatus][] = [
  [OrderStatusEnum.Pending, OrderStatusEnum.Paid],
  [OrderStatusEnum.Pending, OrderStatusEnum.PaymentFailed],
  [OrderStatusEnum.Paid, OrderStatusEnum.Shipped],
  [OrderStatusEnum.Shipped, OrderStatusEnum.Delivered],
  [OrderStatusEnum.Shipped, OrderStatusEnum.DeliveryFailed],
  [OrderStatusEnum.DeliveryFailed, OrderStatusEnum.Refunded],
];

const isAllowed = (from: OrderStatus, to: OrderStatus) =>
  ALLOWED.some(([f, t]) => f === from && t === to);

const FORBIDDEN = ALL.flatMap((from) =>
  ALL.filter((to) => !isAllowed(from, to)).map(
    (to) => [from, to] as [OrderStatus, OrderStatus],
  ),
);

describe("OrderStatusEnum", () => {
  it("tem os valores persistidos esperados", () => {
    expect(ALL).toEqual([
      "PENDING",
      "PAID",
      "PAYMENT_FAILED",
      "SHIPPED",
      "DELIVERED",
      "DELIVERY_FAILED",
      "REFUNDED",
    ]);
  });
});

describe("canTransition", () => {
  it.each(ALLOWED)("permite %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each(FORBIDDEN)("proíbe %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it.each([
    OrderStatusEnum.PaymentFailed,
    OrderStatusEnum.Delivered,
    OrderStatusEnum.Refunded,
  ])("%s é terminal", (from) => {
    expect(ALL.some((to) => canTransition(from, to))).toBe(false);
  });
});
