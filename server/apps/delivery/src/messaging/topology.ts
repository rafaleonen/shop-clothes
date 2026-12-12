import type { Channel } from "amqplib";

/**
 * Topologia do RabbitMQ usada pelo delivery. Os nomes compartilhados (orders, orders.dlx,
 * delivery, retry/DLQ) são contrato entre os serviços: contracts/events/README.md.
 *
 *   [orders] --order.shipped--> delivery.schedule   (o painel despachou: POST /orders/:id/ship)
 *                                  | agenda
 *                                  v
 *                        delivery.wait.{N}s  (TTL N s na fila, sem consumer)
 *                                  | expira (DLX = exchange padrão)
 *                                  v
 *                          delivery.deliver --(publica)--> [delivery] delivery.delivered
 */

export const Exchanges = {
  Orders: "orders",
  OrdersDeadLetter: "orders.dlx",
  Delivery: "delivery",
} as const;

export const RoutingKeys = {
  OrderShipped: "order.shipped",
} as const;

/** O delivery só publica a entrega: o envio é um fato da api (`order.shipped`). */
export const DeliveryRoutingKeys = {
  Delivered: "delivery.delivered",
} as const;

export type DeliveryRoutingKey = (typeof DeliveryRoutingKeys)[keyof typeof DeliveryRoutingKeys];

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
  /** Routing keys ligadas à `exchange`. Vazio: a fila só recebe pelo nome (exchange padrão). */
  readonly bindings: readonly string[];
  /** Padrão: `orders`. */
  readonly exchange?: string;
  /**
   * Routing keys que a fila já ouviu e não ouve mais. Redeclarar a fila não apaga uma ligação
   * antiga no broker: o setup as desfaz (`unbindQueue` de ligação inexistente não falha).
   */
  readonly obsoleteBindings?: readonly string[];
}

/** Recebe o `order.shipped`: agenda a entrega. Antes ouvia o `order.paid`. */
export const scheduleQueue: QueueDefinition = {
  queue: "delivery.schedule",
  bindings: [RoutingKeys.OrderShipped],
  obsoleteBindings: ["order.paid"],
};

/** Recebe o que expirou nas filas de espera: publica o delivered. */
export const deliverQueue: QueueDefinition = {
  queue: "delivery.deliver",
  bindings: [],
};

export const retryQueueOf = (queue: string) => `${queue}.retry`;
export const deadLetterQueueOf = (queue: string) => `${queue}.dlq`;
export const waitQueueOf = (seconds: number) => `delivery.wait.${seconds}s`;

export async function assertExchanges(channel: Channel): Promise<void> {
  await channel.assertExchange(Exchanges.Orders, "topic", { durable: true });
  await channel.assertExchange(Exchanges.OrdersDeadLetter, "direct", { durable: true });
  await channel.assertExchange(Exchanges.Delivery, "topic", { durable: true });
}

/**
 * Fila do consumer com a sua fila de retry e a sua DLQ (o mesmo desenho da api):
 * nack sem requeue → orders.dlx → `{fila}.dlq`; retry = cópia com TTL por mensagem em
 * `{fila}.retry`, que devolve para a fila ao expirar.
 *
 * Declarar uma fila que já existe com OUTROS argumentos falha (PRECONDITION_FAILED).
 */
export async function assertQueueTopology(channel: Channel, definition: QueueDefinition): Promise<void> {
  const { queue, bindings, exchange = Exchanges.Orders, obsoleteBindings = [] } = definition;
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
  for (const routingKey of obsoleteBindings) {
    await channel.unbindQueue(queue, exchange, routingKey);
  }
}

/**
 * Fila de espera de N segundos: TTL na fila (`x-message-ttl`), sem consumer. Ao expirar, a
 * mensagem vai para `delivery.deliver` pela exchange padrão.
 *
 * Uma fila por atraso, e não TTL por mensagem numa fila só: o RabbitMQ só expira a mensagem
 * da frente. Com atrasos diferentes na mesma fila, uma de 5 min seguraria uma de 3 min atrás
 * dela. Numa fila com TTL fixo, a ordem de chegada é a ordem de expiração.
 */
export async function assertWaitQueue(channel: Channel, seconds: number): Promise<void> {
  await channel.assertQueue(waitQueueOf(seconds), {
    durable: true,
    arguments: {
      "x-message-ttl": seconds * 1000,
      "x-dead-letter-exchange": "",
      "x-dead-letter-routing-key": deliverQueue.queue,
    },
  });
}
