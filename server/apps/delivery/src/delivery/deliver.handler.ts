import { z } from "zod";
import type { Clock } from "@/shared/clock";
import type { Logger } from "@/shared/logger";
import {
  InvalidMessageError,
  traceparentOf,
  type IncomingMessage,
  type MessageHandler,
} from "@/messaging/incoming-message";
import { DeliveryRoutingKeys } from "@/messaging/topology";
import type { DeliveryPublisher } from "./delivery-publisher";
import { factId } from "./fact-ids";

const scheduledSchema = z.object({ orderId: z.string().min(1) });

/**
 * Mensagem que saiu da fila de espera (fila `delivery.deliver`): o pedido foi entregue.
 * Publica `delivery.delivered` com `deliveredAt` = agora. O simulador sempre entrega.
 */
export class DeliverHandler implements MessageHandler {
  constructor(
    private readonly publisher: DeliveryPublisher,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async handle(message: IncomingMessage): Promise<void> {
    const parsed = scheduledSchema.safeParse(message.body);
    if (!parsed.success) {
      throw new InvalidMessageError(`agendamento ${message.messageId} inválido: ${parsed.error.message}`);
    }
    const { orderId } = parsed.data;
    if (orderId !== message.aggregateId) {
      throw new InvalidMessageError(
        `agendamento ${message.messageId}: orderId ${orderId} diferente do aggregate-id ${message.aggregateId}`,
      );
    }

    const deliveredAt = this.clock.now();
    await this.publisher.publishFact(DeliveryRoutingKeys.Delivered, {
      messageId: factId(orderId, "delivered"),
      type: DeliveryRoutingKeys.Delivered,
      aggregateId: orderId,
      occurredAt: deliveredAt,
      payload: { deliveredAt: deliveredAt.toISOString() },
      traceparent: traceparentOf(message.headers),
    });

    this.logger.info({ orderId }, "delivery.delivered");
  }
}
