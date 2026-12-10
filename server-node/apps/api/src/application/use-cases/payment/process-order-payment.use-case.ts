import type { Either } from "@/core/either";
import { PaymentGatewayUnavailableError } from "@/application/errors/payment-gateway.errors";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import type { PaymentGateway } from "@/application/ports/payment-gateway";
import type { OrderTransitionOutcome, OrderTransitionTrigger } from "../order/apply-order-transition";
import type { MarkOrderPaid, MarkOrderPaidError } from "../order/mark-order-paid.use-case";
import type { MarkOrderPaymentFailed } from "../order/mark-order-payment-failed.use-case";

export interface ProcessOrderPaymentInput extends Omit<OrderTransitionTrigger, "occurredAt"> {
  /** Do payload de order.created: o worker paga sem consultar o banco. */
  amountCents: number;
  cardLast4: string;
  /**
   * Última tentativa desta mensagem (o retry do consumer esgotou). Com o gateway ainda fora do
   * ar, o pedido é marcado `PAYMENT_FAILED` em vez de a mensagem ir para a DLQ: o cliente recebe
   * uma resposta e o estoque é liberado.
   */
  finalAttempt: boolean;
}

/** Motivo gravado quando o gateway fica fora do ar além das tentativas. */
export const GATEWAY_UNAVAILABLE_REASON = "Gateway de pagamento indisponível";

export const paymentIdempotencyKey = (orderId: string) => `payment:${orderId}`;

/**
 * Cobra o pedido recém-criado (consumer `api.payment`, de `order.created`) e aplica o resultado:
 * aprovado → `MarkOrderPaid`; recusado → `MarkOrderPaymentFailed`.
 *
 * A chamada HTTP fica fora da transação (nada de lock segurado esperando a rede). É segura de
 * repetir: a idempotency key (`payment:{orderId}`) faz o gateway devolver o mesmo resultado numa
 * reentrega, e a inbox da transição descarta a mensagem já aplicada.
 *
 * As datas da transição são o `processedAt` do gateway (a hora do fato). A exceção é a desistência
 * por indisponibilidade: aí o fato é a api desistir, e a data é o relógio da api.
 *
 * Gateway indisponível antes da última tentativa: a exceção sobe e o retry do consumer chama de
 * novo mais tarde (o final `0003` aprova na 3ª).
 */
export class ProcessOrderPayment {
  constructor(
    private readonly gateway: PaymentGateway,
    private readonly markPaid: MarkOrderPaid,
    private readonly markPaymentFailed: MarkOrderPaymentFailed,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async execute(
    input: ProcessOrderPaymentInput,
  ): Promise<Either<MarkOrderPaidError, OrderTransitionOutcome>> {
    const { eventId, consumer, orderId } = input;
    const trigger = { eventId, consumer, orderId };

    let result;
    try {
      result = await this.gateway.charge({
        idempotencyKey: paymentIdempotencyKey(orderId),
        orderId,
        amountCents: input.amountCents,
        cardLast4: input.cardLast4,
      });
    } catch (error) {
      if (!(error instanceof PaymentGatewayUnavailableError) || !input.finalAttempt) throw error;

      this.logger.warn("payment.gateway_gave_up", { orderId, err: error });
      return this.markPaymentFailed.execute({
        ...trigger,
        reason: GATEWAY_UNAVAILABLE_REASON,
        occurredAt: this.clock.now(),
      });
    }

    if (result.status === "approved") {
      return this.markPaid.execute({
        ...trigger,
        paymentReference: result.reference,
        occurredAt: result.processedAt,
      });
    }
    return this.markPaymentFailed.execute({
      ...trigger,
      reason: result.reason,
      occurredAt: result.processedAt,
    });
  }
}
