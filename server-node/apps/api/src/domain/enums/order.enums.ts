export enum OrderStatusEnum {
  Pending = "pending",
  Paid = "paid",
  PaymentFailed = "payment_failed",
  Shipped = "shipped",
  Delivered = "delivered",
}
export type OrderStatus =
  (typeof OrderStatusEnum)[keyof typeof OrderStatusEnum];

// A máquina de estados inteira é esta tabela: fácil de ler, de testar e de mostrar na apresentação.
export const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: [OrderStatusEnum.Paid, OrderStatusEnum.PaymentFailed],
  paid: [OrderStatusEnum.Shipped],
  shipped: [OrderStatusEnum.Delivered],
  payment_failed: [], // terminal
  delivered: [], // terminal
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
