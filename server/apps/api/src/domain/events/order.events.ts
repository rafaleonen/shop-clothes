import { BaseDomainEvent } from "@/core/domain-event";

// Payloads só com primitivos serializáveis: datas vão como string ISO 8601,
// que é o que o consumer recebe depois do JSON (outbox jsonb → RabbitMQ).

export interface OrderCreatedItem {
  readonly productId: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

export class OrderCreated extends BaseDomainEvent {
  readonly name = "order.created";

  // public explícito: a base tem construtor protected, então sem isto não dá para dar `new`.
  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly userId: string;
      // Os workers chamam o payment com este cartão (e nas novas tentativas também),
      // sem precisar consultar o pedido.
      readonly cardLast4: string;
      readonly totalCents: number;
      readonly items: readonly OrderCreatedItem[];
    },
  ) {
    super(orderId, occurredAt);
  }
}

export interface OrderPaidItem {
  readonly productId: string;
  readonly quantity: number;
}

export class OrderPaid extends BaseDomainEvent {
  readonly name = "order.paid";

  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly userId: string;
      readonly paidAt: string; // ISO 8601
      readonly paymentReference: string;
      // O que foi vendido: alimenta o ranking de mais vendidos sem consultar o pedido.
      readonly items: readonly OrderPaidItem[];
    },
  ) {
    super(orderId, occurredAt);
  }
}

export class OrderPaymentFailed extends BaseDomainEvent {
  readonly name = "order.payment_failed";

  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly failedAt: string; // ISO 8601
      readonly reason: string;
    },
  ) {
    super(orderId, occurredAt);
  }
}

export class OrderShipped extends BaseDomainEvent {
  readonly name = "order.shipped";

  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly userId: string;
      readonly shippedAt: string; // ISO 8601
    },
  ) {
    super(orderId, occurredAt);
  }
}

export class OrderDelivered extends BaseDomainEvent {
  readonly name = "order.delivered";

  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly deliveredAt: string; // ISO 8601
    },
  ) {
    super(orderId, occurredAt);
  }
}

/** A entrega falhou depois do envio. Dispara a compensação da saga: o estorno. */
export class OrderDeliveryFailed extends BaseDomainEvent {
  readonly name = "order.delivery_failed";

  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly deliveryFailedAt: string; // ISO 8601
      readonly reason: string;
    },
  ) {
    super(orderId, occurredAt);
  }
}

/** O pagamento de um pedido com entrega falha foi estornado. Fim da compensação. */
export class OrderRefunded extends BaseDomainEvent {
  readonly name = "order.refunded";

  public constructor(
    orderId: string,
    occurredAt: Date,
    readonly payload: {
      readonly refundedAt: string; // ISO 8601
      readonly refundReference: string;
    },
  ) {
    super(orderId, occurredAt);
  }
}
