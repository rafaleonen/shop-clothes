import { z } from "zod";
import type { RecordBestSellersOnOrderPaid } from "@/application/use-cases/best-sellers/record-best-sellers-on-order-paid.use-case";

/**
 * Formato do payload de order.paid na fila (o `payload` de OrderPaid, depois do JSON).
 * O consumer não confia na mensagem: valida antes de chamar o caso de uso.
 */
const orderPaidPayloadSchema = z.object({
  paidAt: z.iso.datetime(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

/** O que o consumer precisa de uma mensagem, independente do cliente AMQP. */
export interface IncomingMessage {
  /** messageId da mensagem = eventId do evento de domínio. */
  messageId: string;
  /** aggregateId do evento (vai num header). */
  orderId: string;
  body: unknown;
}

/** Mensagem que nunca vai ser processada com sucesso: vai direto para a DLQ, sem retry. */
export class InvalidMessageError extends Error {
  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = "InvalidMessageError";
  }
}

/**
 * Consumer do ranking de mais vendidos: traduz order.paid para o caso de uso.
 *
 * TO DO (RabbitMQ, próximo passo):
 * - Fila própria `api.best-sellers` ligada à exchange de pedidos com a routing key
 *   `order.paid` (uma fila por finalidade: falha aqui não atrasa o SSE de status).
 * - Ack manual e prefetch; o wrapper do amqplib monta o IncomingMessage a partir de
 *   `msg.properties.messageId`, do header com o aggregateId e de `JSON.parse(msg.content)`.
 * - Sucesso → ack. InvalidMessageError → nack sem requeue (DLQ). Outro erro
 *   (ex.: Redis fora) → retry com backoff e, esgotado, DLQ.
 * - Extrair o `traceparent` dos headers para continuar o trace (observabilidade).
 */
export class OrderPaidBestSellersConsumer {
  constructor(private readonly useCase: RecordBestSellersOnOrderPaid) {}

  async handle(message: IncomingMessage): Promise<void> {
    const parsed = orderPaidPayloadSchema.safeParse(message.body);
    if (!parsed.success) {
      throw new InvalidMessageError(
        `order.paid inválido (messageId ${message.messageId})`,
        { cause: parsed.error },
      );
    }

    await this.useCase.execute({
      eventId: message.messageId,
      orderId: message.orderId,
      paidAt: new Date(parsed.data.paidAt),
      items: parsed.data.items,
    });
  }
}
