import { z } from "zod";
import type { RecordBestSellersOnOrderPaid } from "@/application/use-cases/best-sellers/record-best-sellers-on-order-paid.use-case";
import {
  InvalidMessageError,
  type IncomingMessage,
  type MessageHandler,
} from "../incoming-message";
import { RoutingKeys, type QueueDefinition } from "../topology";

/** Fila própria: falha aqui não atrasa outros consumers de order.paid (ex.: SSE). */
export const orderPaidBestSellersQueue: QueueDefinition = {
  queue: "api.best-sellers",
  bindings: [RoutingKeys.OrderPaid],
};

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

/**
 * Consumer do ranking de mais vendidos: traduz order.paid para o caso de uso.
 * Ack, retry e DLQ ficam no RabbitMqConsumer; aqui é só a tradução.
 */
export class OrderPaidBestSellersConsumer implements MessageHandler {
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
      orderId: message.aggregateId,
      paidAt: new Date(parsed.data.paidAt),
      items: parsed.data.items,
    });
  }
}
