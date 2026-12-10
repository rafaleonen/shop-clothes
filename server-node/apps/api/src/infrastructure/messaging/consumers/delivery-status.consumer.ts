import { z } from "zod";
import type { DeliverOrder } from "@/application/use-cases/order/deliver-order.use-case";
import type { MarkOrderDeliveryFailed } from "@/application/use-cases/order/mark-order-delivery-failed.use-case";
import type { ShipOrder } from "@/application/use-cases/order/ship-order.use-case";
import {
  InvalidMessageError,
  type IncomingMessage,
  type MessageHandler,
} from "../incoming-message";
import { DeliveryRoutingKeys, Exchanges, type QueueDefinition } from "../topology";
import { failOnTransitionError, invalidPayload } from "./order-transition-failure";

/** Fatos do delivery (exchange `delivery`) → SHIPPED, DELIVERED ou DELIVERY_FAILED. */
export const deliveryStatusQueue: QueueDefinition = {
  queue: "api.delivery-status",
  exchange: Exchanges.Delivery,
  bindings: [DeliveryRoutingKeys.Shipped, DeliveryRoutingKeys.Delivered, DeliveryRoutingKeys.Failed],
};

// Payloads publicados pelo delivery (contracts/events/README.md). A data é a hora do fato.
const shippedSchema = z.object({ shippedAt: z.iso.datetime() });
const deliveredSchema = z.object({ deliveredAt: z.iso.datetime() });
const failedSchema = z.object({ reason: z.string().min(1), failedAt: z.iso.datetime() });

/**
 * Uma fila para os três fatos da entrega, despachados pela routing key. Uma fila só (e não uma
 * por fato) porque a ordem importa: são fatos do mesmo pedido em sequência.
 *
 * A data da transição é a do payload (quando o delivery enviou/entregou), não a hora em que a
 * api consumiu: uma mensagem que passou pelo retry não "atrasa" a entrega.
 *
 * Transição inválida vai para o retry, não direto para a DLQ: com retry, um `delivered` pode
 * ser processado antes do `shipped` que ainda está esperando na fila de retry. Se persistir
 * além das tentativas, aí sim DLQ.
 */
export class DeliveryStatusConsumer implements MessageHandler {
  constructor(
    private readonly ship: ShipOrder,
    private readonly deliver: DeliverOrder,
    private readonly markDeliveryFailed: MarkOrderDeliveryFailed,
  ) {}

  async handle(message: IncomingMessage): Promise<void> {
    const trigger = {
      eventId: message.messageId,
      consumer: deliveryStatusQueue.queue,
      orderId: message.aggregateId,
    };

    const result = await this.dispatch(message, trigger);
    if (result.isLeft()) {
      failOnTransitionError(message, result.value, { retryInvalidTransition: true });
    }
  }

  private dispatch(message: IncomingMessage, trigger: { eventId: string; consumer: string; orderId: string }) {
    switch (message.routingKey) {
      case DeliveryRoutingKeys.Shipped: {
        const parsed = shippedSchema.safeParse(message.body);
        if (!parsed.success) throw invalidPayload(message, parsed.error);
        return this.ship.execute({ ...trigger, occurredAt: new Date(parsed.data.shippedAt) });
      }
      case DeliveryRoutingKeys.Delivered: {
        const parsed = deliveredSchema.safeParse(message.body);
        if (!parsed.success) throw invalidPayload(message, parsed.error);
        return this.deliver.execute({ ...trigger, occurredAt: new Date(parsed.data.deliveredAt) });
      }
      case DeliveryRoutingKeys.Failed: {
        const parsed = failedSchema.safeParse(message.body);
        if (!parsed.success) throw invalidPayload(message, parsed.error);
        return this.markDeliveryFailed.execute({
          ...trigger,
          reason: parsed.data.reason,
          occurredAt: new Date(parsed.data.failedAt),
        });
      }
      default:
        throw new InvalidMessageError(
          `routing key inesperada em ${deliveryStatusQueue.queue}: ${message.routingKey}`,
        );
    }
  }
}
