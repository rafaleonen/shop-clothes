import { z } from "zod";
import type { ProcessOrderPayment } from "@/application/use-cases/payment/process-order-payment.use-case";
import {
  retryCountFromHeaders,
  type IncomingMessage,
  type MessageHandler,
} from "../incoming-message";
import { RoutingKeys, type QueueDefinition } from "../topology";
import {
  failOnTransitionError,
  invalidPayload,
  rethrowGatewayError,
} from "./order-transition-failure";

/** Cobra o pedido criado: pede a cobrança ao payment (PAID / PAYMENT_FAILED vêm pelo webhook). */
export const orderCreatedPaymentQueue: QueueDefinition = {
  queue: "api.payment",
  bindings: [RoutingKeys.OrderCreated],
};

/** Payload de order.created (OrderCreated). Cartão e total vão para o payment. */
const orderCreatedPayloadSchema = z.object({
  userId: z.string().min(1),
  cardLast4: z.string().regex(/^\d{4}$/),
  totalCents: z.int().positive(),
  items: z.array(z.unknown()).min(1),
});

/**
 * Consumer do pagamento. Destino da mensagem:
 * - cobrança pedida (o payment aceitou), ou desistência aplicada → ack;
 * - payment fora do ar (PaymentGatewayUnavailableError) → retry com atraso, chamando de novo
 *   com a mesma idempotency key; na última tentativa (`x-retry-count` = `maxRetries`) o caso
 *   de uso desiste e marca PAYMENT_FAILED, em vez de a mensagem ir para a DLQ;
 * - payment recusou a requisição (4xx), payload inválido, pedido inexistente → DLQ;
 * - conflito de version → retry.
 */
export class OrderCreatedPaymentConsumer implements MessageHandler {
  constructor(
    private readonly useCase: ProcessOrderPayment,
    /** O mesmo `maxRetries` do RabbitMqConsumer: diz qual é a última tentativa. */
    private readonly maxRetries: number,
  ) {}

  async handle(message: IncomingMessage): Promise<void> {
    const parsed = orderCreatedPayloadSchema.safeParse(message.body);
    if (!parsed.success) throw invalidPayload(message, parsed.error);

    const result = await this.useCase
      .execute({
        eventId: message.messageId,
        consumer: orderCreatedPaymentQueue.queue,
        orderId: message.aggregateId,
        amountCents: parsed.data.totalCents,
        cardLast4: parsed.data.cardLast4,
        finalAttempt: retryCountFromHeaders(message.headers) >= this.maxRetries,
      })
      .catch((error: unknown) => rethrowGatewayError(message, error));

    if (result.isLeft()) failOnTransitionError(message, result.value);
  }
}
