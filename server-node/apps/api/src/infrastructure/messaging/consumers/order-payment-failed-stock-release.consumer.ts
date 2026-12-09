import { z } from "zod";
import type { ReleaseStockOnPaymentFailed } from "@/application/use-cases/stock/release-stock-on-payment-failed.use-case";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import { InvalidStockOperationError } from "@/domain/errors/stock.errors";
import {
  InvalidMessageError,
  type IncomingMessage,
  type MessageHandler,
} from "../incoming-message";
import { RoutingKeys, type QueueDefinition } from "../topology";

/** Fila própria da compensação da saga: libera o estoque quando o pagamento é recusado. */
export const orderPaymentFailedStockReleaseQueue: QueueDefinition = {
  queue: "api.stock-release",
  bindings: [RoutingKeys.OrderPaymentFailed],
};

/**
 * Formato do payload de order.payment_failed (o `payload` de OrderPaymentFailed, depois do JSON).
 * O caso de uso só precisa do id do pedido (header aggregate-id), mas a mensagem é validada
 * inteira: um payload fora do contrato indica um publisher com bug.
 */
const orderPaymentFailedPayloadSchema = z.object({
  failedAt: z.iso.datetime(),
  reason: z.string().min(1),
});

/**
 * Consumer da compensação: traduz order.payment_failed para o caso de uso e decide, pelo erro,
 * o que o RabbitMqConsumer faz com a mensagem:
 * - sucesso ou duplicata (`already_released`) → retorna → ack;
 * - pedido inexistente ou reserva que não cobre o pedido → InvalidMessageError → DLQ
 *   (tentar de novo não muda nada; precisa de alguém olhando);
 * - conflito de version que sobrou depois das tentativas do caso de uso → Error → retry.
 */
export class OrderPaymentFailedStockReleaseConsumer implements MessageHandler {
  constructor(private readonly useCase: ReleaseStockOnPaymentFailed) {}

  async handle(message: IncomingMessage): Promise<void> {
    const parsed = orderPaymentFailedPayloadSchema.safeParse(message.body);
    if (!parsed.success) {
      throw new InvalidMessageError(
        `order.payment_failed inválido (messageId ${message.messageId})`,
        { cause: parsed.error },
      );
    }

    const result = await this.useCase.execute({
      eventId: message.messageId,
      consumer: orderPaymentFailedStockReleaseQueue.queue,
      orderId: message.aggregateId,
    });
    if (result.isRight()) return;

    const error = result.value;
    if (
      error instanceof OrderNotFoundError ||
      error instanceof InvalidStockOperationError
    ) {
      throw new InvalidMessageError(
        `Não foi possível liberar o estoque do pedido ${message.aggregateId}: ${error.message}`,
        { cause: error },
      );
    }
    throw new Error(
      `Estoque do pedido ${message.aggregateId} ainda em disputa: ${error.message}`,
      { cause: error },
    );
  }
}
