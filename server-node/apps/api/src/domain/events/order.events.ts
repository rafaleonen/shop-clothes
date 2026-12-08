import { BaseDomainEvent } from "@/core/domain-event";

export interface OrderCreatedItem {
  readonly productId: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

export class OrderCreated extends BaseDomainEvent {
  readonly name = "order.created";

  constructor(
    orderId: string,
    readonly payload: {
      readonly userId: string;
      readonly totalCents: number;
      readonly items: readonly OrderCreatedItem[];
    },
  ) {
    super(orderId);
  }
}

export class OrderPaid extends BaseDomainEvent {
  readonly name = "order.paid";

  constructor(
    orderId: string,
    readonly payload: {
      readonly paidAt: Date;
      readonly paymentReference: string;
    },
  ) {
    super(orderId);
  }
}

export class OrderPaymentFailed extends BaseDomainEvent {
  readonly name = "order.payment_failed";

  constructor(
    orderId: string,
    readonly payload: {
      readonly failedAt: Date;
      readonly reason: string;
    },
  ) {
    super(orderId);
  }
}

export class OrderShipped extends BaseDomainEvent {
  readonly name = "order.shipped";

  // public explícito: a base tem construtor protected, então sem isto não dá para dar `new`.
  public constructor(
    orderId: string,
    readonly payload: {
      readonly shippedAt: Date;
    },
  ) {
    super(orderId);
  }
}

export class OrderDelivered extends BaseDomainEvent {
  readonly name = "order.delivered";

  // public explícito: a base tem construtor protected, então sem isto não dá para dar `new`.
  public constructor(
    orderId: string,
    readonly payload: {
      readonly deliveredAt: Date;
    },
  ) {
    super(orderId);
  }
}
