import type { Channel } from "amqplib";

/**
 * Topologia do RabbitMQ usada pelo notification. Os nomes compartilhados (orders, orders.dlx,
 * retry/DLQ) são contrato entre os serviços: contracts/events/README.md.
 *
 *   [orders] --order.*--> notification.email  (e-mail pelo SMTP / Mailpit)
 *            --order.*--> notification.push   (push pelo ntfy, tópico phone-{phone})
 *
 * Uma fila por canal: uma falha no SMTP vai para o retry sem reenviar o push, e vice-versa.
 */

export const Exchanges = {
  Orders: "orders",
  OrdersDeadLetter: "orders.dlx",
} as const;

export const OrderRoutingKeys = {
  Created: "order.created",
  Paid: "order.paid",
  PaymentFailed: "order.payment_failed",
  Shipped: "order.shipped",
  Delivered: "order.delivered",
  DeliveryFailed: "order.delivery_failed",
  Refunded: "order.refunded",
} as const;

export type OrderRoutingKey = (typeof OrderRoutingKeys)[keyof typeof OrderRoutingKeys];

export const ORDER_ROUTING_KEYS: readonly OrderRoutingKey[] = Object.values(OrderRoutingKeys);

export function isOrderRoutingKey(value: string): value is OrderRoutingKey {
  return (ORDER_ROUTING_KEYS as readonly string[]).includes(value);
}

export const Headers = {
  AggregateId: "aggregate-id",
  RetryCount: "x-retry-count",
  /** Routing key de publicação, preservada nas cópias do retry (ver originalRoutingKeyOf). */
  OriginalRoutingKey: "x-original-routing-key",
  TraceParent: "traceparent",
} as const;

/** Uma fila de consumer: o nome e o que ela ouve. */
export interface QueueDefinition {
  /** Convenção: "{serviço}.{finalidade}". */
  readonly queue: string;
  /** Routing keys ligadas à `exchange`. */
  readonly bindings: readonly string[];
  /** Padrão: `orders`. */
  readonly exchange?: string;
}

export const emailQueue: QueueDefinition = {
  queue: "notification.email",
  bindings: ORDER_ROUTING_KEYS,
};

export const pushQueue: QueueDefinition = {
  queue: "notification.push",
  bindings: ORDER_ROUTING_KEYS,
};

export const retryQueueOf = (queue: string) => `${queue}.retry`;
export const deadLetterQueueOf = (queue: string) => `${queue}.dlq`;

export async function assertExchanges(channel: Channel): Promise<void> {
  await channel.assertExchange(Exchanges.Orders, "topic", { durable: true });
  await channel.assertExchange(Exchanges.OrdersDeadLetter, "direct", { durable: true });
}

/**
 * Fila do consumer com a sua fila de retry e a sua DLQ (o mesmo desenho da api):
 * nack sem requeue → orders.dlx → `{fila}.dlq`; retry = cópia com TTL por mensagem em
 * `{fila}.retry`, que devolve para a fila ao expirar.
 *
 * Declarar uma fila que já existe com OUTROS argumentos falha (PRECONDITION_FAILED).
 */
export async function assertQueueTopology(channel: Channel, definition: QueueDefinition): Promise<void> {
  const { queue, bindings, exchange = Exchanges.Orders } = definition;
  const dlq = deadLetterQueueOf(queue);

  await assertExchanges(channel);

  await channel.assertQueue(dlq, { durable: true });
  await channel.bindQueue(dlq, Exchanges.OrdersDeadLetter, dlq);

  await channel.assertQueue(retryQueueOf(queue), {
    durable: true,
    arguments: { "x-dead-letter-exchange": "", "x-dead-letter-routing-key": queue },
  });

  await channel.assertQueue(queue, {
    durable: true,
    arguments: { "x-dead-letter-exchange": Exchanges.OrdersDeadLetter, "x-dead-letter-routing-key": dlq },
  });
  for (const routingKey of bindings) {
    await channel.bindQueue(queue, exchange, routingKey);
  }
}
