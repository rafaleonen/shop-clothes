import { describe, expect, it } from "vitest";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { makeOrder } from "@test/factories/make-order";
import { makeOrderItem } from "@test/factories/make-order-item";
import { makeOrderLines } from "@test/factories/make-order-lines";
import {
  cardLast4,
  money,
  productName,
  quantity,
  sku,
} from "@test/helpers/value-objects";
import { OrderMapper } from "./order.mapper";

type OrderRow = Parameters<typeof OrderMapper.toDomain>[0];
type OrderItemRow = Parameters<typeof OrderMapper.toDomain>[1][number];

const orderRow: OrderRow = {
  id: "order-1",
  userId: "user-1",
  status: "PENDING",
  cardLast4: "0001",
  totalCents: 9980,
  paymentReference: null,
  refundReference: null,
  failureReason: null,
  placedAt: "2026-01-01T10:00:00.000Z",
  paidAt: null,
  failedAt: null,
  shippedAt: null,
  deliveredAt: null,
  deliveryFailedAt: null,
  refundedAt: null,
  version: 0,
};

const itemRows: OrderItemRow[] = [
  {
    id: "order-item-1",
    orderId: "order-1",
    productId: "product-1",
    productName: "Camiseta Básica",
    sku: "CAM-001",
    unitPriceCents: 4990,
    quantity: 2,
  },
  {
    id: "order-item-2",
    orderId: "order-1",
    productId: "product-2",
    productName: "Calça Jeans",
    sku: "CAL-002",
    unitPriceCents: 15990,
    quantity: 1,
  },
];

/** Todas as colunas anuláveis preenchidas (combinação artificial: o mapper não aplica regra de negócio). */
const fullRow: OrderRow = {
  ...orderRow,
  status: "REFUNDED",
  cardLast4: "0003",
  totalCents: 25970,
  paymentReference: "pay-123",
  refundReference: "ref-456",
  failureReason: "transportadora extraviou",
  paidAt: "2026-01-01T10:05:00.000Z",
  failedAt: "2026-01-01T10:06:00.000Z",
  shippedAt: "2026-01-01T11:00:00.000Z",
  deliveredAt: "2026-01-02T11:00:00.000Z",
  deliveryFailedAt: "2026-01-02T12:00:00.000Z",
  refundedAt: "2026-01-02T13:00:00.000Z",
  version: 5,
};

describe("OrderMapper", () => {
  describe("toDomain", () => {
    it("monta o pedido pendente a partir da linha e dos itens", () => {
      const order = OrderMapper.toDomain(orderRow, itemRows);

      expect(order.id).toBe("order-1");
      expect(order.userId).toBe("user-1");
      expect(order.status).toBe(OrderStatusEnum.Pending);
      expect(order.cardLast4.value).toBe("0001");
      expect(order.paymentReference).toBeNull();
      expect(order.refundReference).toBeNull();
      expect(order.failureReason).toBeNull();
      expect(order.placedAt).toEqual(new Date("2026-01-01T10:00:00Z"));
      expect(order.paidAt).toBeNull();
      expect(order.failedAt).toBeNull();
      expect(order.shippedAt).toBeNull();
      expect(order.deliveredAt).toBeNull();
      expect(order.deliveryFailedAt).toBeNull();
      expect(order.refundedAt).toBeNull();
      expect(order.version).toBe(0);
    });

    it("monta os itens com o snapshot do momento da compra", () => {
      const [first, second] = OrderMapper.toDomain(orderRow, itemRows).items;

      expect(first?.id).toBe("order-item-1");
      expect(first?.productId).toBe("product-1");
      expect(first?.productName.value).toBe("Camiseta Básica");
      expect(first?.sku.value).toBe("CAM-001");
      expect(first?.unitPrice.cents).toBe(4990);
      expect(first?.quantity.value).toBe(2);
      expect(second?.id).toBe("order-item-2");
      expect(second?.subtotal.cents).toBe(15990);
    });

    it("calcula o total pelos itens e ignora total_cents", () => {
      const order = OrderMapper.toDomain(
        { ...orderRow, totalCents: 1 },
        itemRows,
      );

      expect(order.total.cents).toBe(2 * 4990 + 15990);
    });

    it("converte todas as datas e referências preenchidas", () => {
      const order = OrderMapper.toDomain(fullRow, itemRows);

      expect(order.cardLast4.value).toBe("0003");
      expect(order.paymentReference).toBe("pay-123");
      expect(order.refundReference).toBe("ref-456");
      expect(order.failureReason).toBe("transportadora extraviou");
      expect(order.paidAt).toEqual(new Date("2026-01-01T10:05:00Z"));
      expect(order.failedAt).toEqual(new Date("2026-01-01T10:06:00Z"));
      expect(order.shippedAt).toEqual(new Date("2026-01-01T11:00:00Z"));
      expect(order.deliveredAt).toEqual(new Date("2026-01-02T11:00:00Z"));
      expect(order.deliveryFailedAt).toEqual(new Date("2026-01-02T12:00:00Z"));
      expect(order.refundedAt).toEqual(new Date("2026-01-02T13:00:00Z"));
      expect(order.version).toBe(5);
    });

    it.each([
      ["PENDING", OrderStatusEnum.Pending],
      ["PAID", OrderStatusEnum.Paid],
      ["PAYMENT_FAILED", OrderStatusEnum.PaymentFailed],
      ["SHIPPED", OrderStatusEnum.Shipped],
      ["DELIVERED", OrderStatusEnum.Delivered],
      ["DELIVERY_FAILED", OrderStatusEnum.DeliveryFailed],
      ["REFUNDED", OrderStatusEnum.Refunded],
    ] as const)("mapeia o status %s", (status, expected) => {
      const order = OrderMapper.toDomain({ ...orderRow, status }, itemRows);

      expect(order.status).toBe(expected);
    });

    it("nasce sem eventos pendentes (restore)", () => {
      expect(OrderMapper.toDomain(orderRow, itemRows).pullEvents()).toEqual([]);
    });
  });

  describe("toPersistence", () => {
    it("converte o pedido na linha, gravando o total calculado", () => {
      const order = makeOrder({
        status: OrderStatusEnum.Paid,
        cardLast4: cardLast4("0002"),
        paymentReference: "pay-123",
        paidAt: new Date("2026-01-01T10:05:00Z"),
        version: 1,
      });

      expect(OrderMapper.toPersistence(order)).toEqual({
        id: "order-1",
        userId: "user-1",
        status: "PAID",
        cardLast4: "0002",
        totalCents: 9980,
        paymentReference: "pay-123",
        refundReference: null,
        failureReason: null,
        placedAt: "2026-01-01T10:00:00.000Z",
        paidAt: "2026-01-01T10:05:00.000Z",
        failedAt: null,
        shippedAt: null,
        deliveredAt: null,
        deliveryFailedAt: null,
        refundedAt: null,
        version: 1,
      });
    });
  });

  describe("toPersistenceItems", () => {
    it("converte cada item numa linha ligada ao pedido", () => {
      const order = makeOrder(
        {
          lines: makeOrderLines([
            makeOrderItem(),
            makeOrderItem(
              {
                productId: "product-2",
                productName: productName("Calça Jeans"),
                sku: sku("CAL-002"),
                unitPrice: money(15990),
                quantity: quantity(1),
              },
              "order-item-2",
            ),
          ]),
        },
        "order-9",
      );

      expect(OrderMapper.toPersistenceItems(order)).toEqual([
        {
          id: "order-item-1",
          orderId: "order-9",
          productId: "product-1",
          productName: "Camiseta Básica",
          sku: "CAM-001",
          unitPriceCents: 4990,
          quantity: 2,
        },
        {
          id: "order-item-2",
          orderId: "order-9",
          productId: "product-2",
          productName: "Calça Jeans",
          sku: "CAL-002",
          unitPriceCents: 15990,
          quantity: 1,
        },
      ]);
    });
  });

  describe("ida e volta", () => {
    it.each([
      ["pendente", { ...orderRow, totalCents: 25970 }],
      ["com todas as colunas", fullRow],
    ])("preserva a linha do pedido (%s)", (_label, row) => {
      const order = OrderMapper.toDomain(row, itemRows);

      expect(OrderMapper.toPersistence(order)).toEqual(row);
    });

    it("preserva as linhas dos itens", () => {
      const order = OrderMapper.toDomain(orderRow, itemRows);

      expect(OrderMapper.toPersistenceItems(order)).toEqual(itemRows);
    });
  });

  describe("histórico de status", () => {
    const AT = new Date("2026-01-01T10:05:00.123Z");

    it("toPersistenceStatusChanges: cada mudança vira uma linha ligada ao pedido, data em ISO", () => {
      expect(
        OrderMapper.toPersistenceStatusChanges("order-1", [
          { status: OrderStatusEnum.Pending, reason: null, occurredAt: AT },
          { status: OrderStatusEnum.PaymentFailed, reason: "recusado", occurredAt: AT },
        ]),
      ).toEqual([
        { orderId: "order-1", status: "PENDING", reason: null, occurredAt: "2026-01-01T10:05:00.123Z" },
        { orderId: "order-1", status: "PAYMENT_FAILED", reason: "recusado", occurredAt: "2026-01-01T10:05:00.123Z" },
      ]);
    });

    it("statusChangeToRecord: linha → registro com o id da tabela e a data como Date", () => {
      expect(
        OrderMapper.statusChangeToRecord({
          id: 7,
          orderId: "order-1",
          status: "DELIVERY_FAILED",
          reason: "extraviado",
          occurredAt: "2026-01-01T10:05:00.123Z",
        }),
      ).toEqual({ id: 7, status: OrderStatusEnum.DeliveryFailed, reason: "extraviado", occurredAt: AT });
    });
  });
});
