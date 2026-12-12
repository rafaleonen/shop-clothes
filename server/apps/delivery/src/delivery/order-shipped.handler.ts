import type { Clock } from "@/shared/clock";
import type { Logger } from "@/shared/logger";
import {
  InvalidMessageError,
  traceparentOf,
  type IncomingMessage,
  type MessageHandler,
} from "@/messaging/incoming-message";
import { RoutingKeys } from "@/messaging/topology";
import { pickBucket } from "./delay-buckets";
import type { DeliveryPublisher } from "./delivery-publisher";
import { factId } from "./fact-ids";

/** Tipo da mensagem interna que espera na fila de TTL. */
export const DELIVERY_SCHEDULED = "delivery.scheduled";

export interface OrderShippedHandlerDeps {
  publisher: DeliveryPublisher;
  clock: Clock;
  logger: Logger;
  /** Filas de espera disponíveis, em segundos (delayBuckets). */
  waitBucketsSeconds: readonly number[];
  random?: () => number;
}

/**
 * `order.shipped` (fila `delivery.schedule`): o painel despachou o pedido
 * (`POST /orders/:id/ship` da api), e a entrega acontece depois de um atraso sorteado.
 *
 * Só agenda: mensagem `{ orderId }` numa fila de espera. O envio já é um fato da api (o
 * `SHIPPED` está gravado), então o delivery não publica mais `delivery.shipped`.
 *
 * O ack só sai depois do confirm do agendamento: um crash no meio reentrega o `order.shipped`,
 * que agenda de novo com o mesmo id; o `delivered` repetido é descartado pela inbox da api.
 */
export class OrderShippedHandler implements MessageHandler {
  constructor(private readonly deps: OrderShippedHandlerDeps) {}

  async handle(message: IncomingMessage): Promise<void> {
    if (message.routingKey !== RoutingKeys.OrderShipped) {
      throw new InvalidMessageError(`routing key inesperada em delivery.schedule: ${message.routingKey}`);
    }

    const { publisher, clock, logger, waitBucketsSeconds } = this.deps;
    const orderId = message.aggregateId;
    const delaySeconds = pickBucket(waitBucketsSeconds, this.deps.random);

    await publisher.scheduleDelivery(delaySeconds, {
      messageId: factId(orderId, "delivered"),
      type: DELIVERY_SCHEDULED,
      aggregateId: orderId,
      occurredAt: clock.now(),
      payload: { orderId },
      traceparent: traceparentOf(message.headers),
    });

    logger.info({ orderId, delaySeconds }, "delivery.scheduled");
  }
}
