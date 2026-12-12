export enum OrderStatusEnum {
  Pending = "PENDING",
  Paid = "PAID",
  PaymentFailed = "PAYMENT_FAILED",
  Shipped = "SHIPPED",
  Delivered = "DELIVERED",
  DeliveryFailed = "DELIVERY_FAILED",
  Refunded = "REFUNDED",
}
export type OrderStatus =
  (typeof OrderStatusEnum)[keyof typeof OrderStatusEnum];

// A máquina de estados inteira é esta tabela: fácil de ler, de testar e de mostrar na apresentação.
export const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: [OrderStatusEnum.Paid, OrderStatusEnum.PaymentFailed],
  PAID: [OrderStatusEnum.Shipped],
  SHIPPED: [OrderStatusEnum.Delivered, OrderStatusEnum.DeliveryFailed],
  DELIVERY_FAILED: [OrderStatusEnum.Refunded], // a saga compensa com o estorno
  PAYMENT_FAILED: [], // terminal
  DELIVERED: [], // terminal
  REFUNDED: [], // terminal
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
