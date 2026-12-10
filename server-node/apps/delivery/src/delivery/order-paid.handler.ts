import type { Clock } from "@/shared/clock";
import type { Logger } from "@/shared/logger";
import {
  InvalidMessageError,
  traceparentOf,
  type IncomingMessage,
  type MessageHandler,
} from "@/messaging/incoming-message";
import { DeliveryRoutingKeys, RoutingKeys } from "@/messaging/topology";
import { pickBucket } from "./delay-buckets";
import type { DeliveryPublisher } from "./delivery-publisher";
import { factId } from "./fact-ids";

/** Tipo da mensagem interna que espera na fila de TTL. */
export const DELIVERY_SCHEDULED = "delivery.scheduled";

export interface OrderPaidHandlerDeps {
  publisher: DeliveryPublisher;
  clock: Clock;
  logger: Logger;
  /** Filas de espera disponíveis, em segundos (delayBuckets). */
  waitBucketsSeconds: readonly number[];
  random?: () => number;
}

/**
 * `order.paid` (fila `delivery.schedule`): o pedido sai para entrega na hora e é entregue
 * depois de um atraso sorteado.
 *
 * 1. publica `delivery.shipped` com `shippedAt` = agora;
 * 2. agenda a entrega: mensagem `{ orderId }` numa fila de espera.
 *
 * Nessa ordem, e o ack só sai depois dos dois confirms: um crash no meio reentrega o
 * `order.paid`, que republica o mesmo shipped (mesmo id, descartado pela inbox da api).
 */
export class OrderPaidHandler implements MessageHandler {
  constructor(private readonly deps: OrderPaidHandlerDeps) {}

  async handle(message: IncomingMessage): Promise<void> {
    if (message.routingKey !== RoutingKeys.OrderPaid) {
      throw new InvalidMessageError(`routing key inesperada em delivery.schedule: ${message.routingKey}`);
    }

    const { publisher, clock, logger, waitBucketsSeconds } = this.deps;
    const orderId = message.aggregateId;
    const traceparent = traceparentOf(message.headers);
    const shippedAt = clock.now();

    await publisher.publishFact(DeliveryRoutingKeys.Shipped, {
      messageId: factId(orderId, "shipped"),
      type: DeliveryRoutingKeys.Shipped,
      aggregateId: orderId,
      occurredAt: shippedAt,
      payload: { shippedAt: shippedAt.toISOString() },
      traceparent,
    });

    const delaySeconds = pickBucket(waitBucketsSeconds, this.deps.random);
    await publisher.scheduleDelivery(delaySeconds, {
      messageId: factId(orderId, "delivered"),
      type: DELIVERY_SCHEDULED,
      aggregateId: orderId,
      occurredAt: shippedAt,
      payload: { orderId },
      traceparent,
    });

    logger.info({ orderId, delaySeconds }, "delivery.shipped");
  }
}
