import { z } from "zod";
import type { RefundOrder } from "@/application/use-cases/payment/refund-order.use-case";
import type { IncomingMessage, MessageHandler } from "../incoming-message";
import { RoutingKeys, type QueueDefinition } from "../topology";
import {
  failOnTransitionError,
  invalidPayload,
  rethrowGatewayError,
} from "./order-transition-failure";

/** Compensação da saga quando a entrega falha: pede o estorno ao payment (REFUNDED vem pelo webhook). */
export const orderDeliveryFailedRefundQueue: QueueDefinition = {
  queue: "api.refund",
  bindings: [RoutingKeys.OrderDeliveryFailed],
};

/** Payload de order.delivery_failed (OrderDeliveryFailed). O estorno lê o resto do pedido. */
const orderDeliveryFailedPayloadSchema = z.object({
  reason: z.string().min(1),
  deliveryFailedAt: z.iso.datetime(),
});

/**
 * Consumer do estorno. Destino da mensagem:
 * - estorno pedido (o payment aceitou) ou já estornado → ack;
 * - payment fora do ar → retry (mesma idempotency key `refund:{orderId}`); esgotou → DLQ, para
 *   alguém reprocessar (o estorno é devido, não há desistência);
 * - payment recusou a requisição (4xx), payload inválido, pedido inexistente ou fora de
 *   DELIVERY_FAILED → DLQ;
 * - conflito de version → retry.
 */
export class OrderDeliveryFailedRefundConsumer implements MessageHandler {
  constructor(private readonly useCase: RefundOrder) {}

  async handle(message: IncomingMessage): Promise<void> {
    const parsed = orderDeliveryFailedPayloadSchema.safeParse(message.body);
    if (!parsed.success) throw invalidPayload(message, parsed.error);

    const result = await this.useCase
      .execute({
        eventId: message.messageId,
        consumer: orderDeliveryFailedRefundQueue.queue,
        orderId: message.aggregateId,
      })
      .catch((error: unknown) => rethrowGatewayError(message, error));

    if (result.isLeft()) failOnTransitionError(message, result.value);
  }
}
