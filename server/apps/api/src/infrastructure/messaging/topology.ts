import type { Channel } from "amqplib";

/**
 * Topologia do RabbitMQ. É contrato entre os serviços: os mesmos nomes valem para
 * api, worker, delivery e notification (documentados em contracts/events/README.md).
 *
 *   publisher ──order.paid──▶ [orders] (topic)
 *                                 │ binding "order.paid"
 *                                 ▼
 *                         api.best-sellers ──(nack)──▶ [orders.dlx] ──▶ api.best-sellers.dlq
 *                            ▲        │
 *          (expira, volta)   │        │ falha transitória
 *                            └── api.best-sellers.retry ◀┘
 *
 * O delivery publica os próprios fatos em outra exchange (`delivery`, routing keys `delivery.*`);
 * a fila `api.delivery-status` se liga a ela. Retry e DLQ seguem iguais (DLX `orders.dlx`).
 */

export const Exchanges = {
  /** Eventos de pedido. Topic: cada fila escolhe o que ouve ("order.paid", "order.*"). */
  Orders: "orders",
  /** Para onde vão as mensagens rejeitadas (nack sem requeue). */
  OrdersDeadLetter: "orders.dlx",
  /** Fatos da entrega, publicados pelo serviço delivery. Topic. A api só consome. */
  Delivery: "delivery",
} as const;

/** Routing keys = nomes dos eventos de domínio (OrderPaid.name...). */
export const RoutingKeys = {
  OrderCreated: "order.created",
  OrderPaid: "order.paid",
  OrderPaymentFailed: "order.payment_failed",
  OrderShipped: "order.shipped",
  OrderDelivered: "order.delivered",
  OrderDeliveryFailed: "order.delivery_failed",
  OrderRefunded: "order.refunded",
} as const;

/**
 * Routing keys da exchange `delivery` (publicadas pelo delivery). Não há mais
 * `delivery.shipped`: o envio é um comando do painel (`POST /orders/:id/ship`).
 */
export const DeliveryRoutingKeys = {
  Delivered: "delivery.delivered",
  Failed: "delivery.failed",
} as const;

export const Headers = {
  AggregateId: "aggregate-id",
  RetryCount: "x-retry-count",
  /** Routing key de publicação, preservada nas cópias do retry (ver originalRoutingKeyOf). */
  OriginalRoutingKey: "x-original-routing-key",
  TraceParent: "traceparent",
} as const;

/** Uma fila de consumer: o nome e o que ela ouve. */
export interface QueueDefinition {
  /** Convenção: "{serviço}.{finalidade}" ("api.best-sellers"). Uma fila por finalidade. */
  readonly queue: string;
  /** Routing keys (ou padrões topic) ligadas à exchange (`exchange`). */
  readonly bindings: readonly string[];
  /** Exchange de onde vêm as mensagens. Padrão: `orders`. */
  readonly exchange?: string;
  /**
   * Routing keys que a fila já ouviu e não ouve mais. Redeclarar a fila não apaga uma ligação
   * antiga no broker: o setup as desfaz (`unbindQueue` de ligação inexistente não falha).
   */
  readonly obsoleteBindings?: readonly string[];
}

export const retryQueueOf = (queue: string) => `${queue}.retry`;
export const deadLetterQueueOf = (queue: string) => `${queue}.dlq`;

/** Idempotente: declarar de novo o que já existe igual não faz nada. */
export async function assertExchanges(channel: Channel): Promise<void> {
  await channel.assertExchange(Exchanges.Orders, "topic", { durable: true });
  await channel.assertExchange(Exchanges.OrdersDeadLetter, "direct", {
    durable: true,
  });
  await channel.assertExchange(Exchanges.Delivery, "topic", { durable: true });
}

/**
 * Declara a fila do consumer com a sua fila de retry e a sua DLQ.
 *
 * - Fila principal: nack sem requeue vai para a DLX, com a routing key da DLQ.
 * - Retry: o consumer publica a cópia aqui com `expiration` (TTL por mensagem);
 *   quando expira, a mensagem volta para a fila principal (DLX = exchange padrão).
 *   Sem x-message-ttl na fila: mudar o atraso na config não exige recriar a fila.
 * - DLQ: guarda o que falhou de vez, para inspecionar no painel e reprocessar à mão.
 *
 * Atenção: declarar uma fila que já existe com OUTROS argumentos falha
 * (PRECONDITION_FAILED). Mudou os argumentos? Apague a fila antes.
 */
export async function assertQueueTopology(
  channel: Channel,
  definition: QueueDefinition,
): Promise<void> {
  const { queue, bindings, exchange = Exchanges.Orders, obsoleteBindings = [] } = definition;
  const dlq = deadLetterQueueOf(queue);

  await assertExchanges(channel);

  await channel.assertQueue(dlq, { durable: true });
  await channel.bindQueue(dlq, Exchanges.OrdersDeadLetter, dlq);

  await channel.assertQueue(retryQueueOf(queue), {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": "", // exchange padrão: entrega direto na fila pelo nome
      "x-dead-letter-routing-key": queue,
    },
  });

  await channel.assertQueue(queue, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": Exchanges.OrdersDeadLetter,
      "x-dead-letter-routing-key": dlq,
    },
  });
  for (const routingKey of bindings) {
    await channel.bindQueue(queue, exchange, routingKey);
  }
  for (const routingKey of obsoleteBindings) {
    await channel.unbindQueue(queue, exchange, routingKey);
  }
}
