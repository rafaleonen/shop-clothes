import { right, type Either } from "@/core/either";
import { PaymentGatewayUnavailableError } from "@/application/errors/payment-gateway.errors";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import type { PaymentGateway } from "@/application/ports/payment-gateway";
import type {
  OrderTransitionError,
  OrderTransitionOutcome,
  OrderTransitionTrigger,
} from "../order/apply-order-transition";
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
 * - `requested`: o gateway aceitou a cobrança; o resultado chega pelo webhook;
 * - os outcomes da transição, quando o caso de uso desiste e marca `PAYMENT_FAILED`.
 */
export type ProcessOrderPaymentOutcome = "requested" | OrderTransitionOutcome;

/**
 * Pede a cobrança do pedido recém-criado (consumer `api.payment`, de `order.created`). O payment
 * é assíncrono: aceita (202) e avisa o resultado depois pelo webhook, onde `ApplyPaymentWebhook`
 * aplica `PAID` ou `PAYMENT_FAILED`. Aqui não há transição nem inbox no caminho feliz.
 *
 * É seguro repetir: a idempotency key (`payment:{orderId}`) faz o gateway devolver o mesmo
 * pagamento numa reentrega, sem cobrar nem avisar de novo.
 *
 * Gateway indisponível antes da última tentativa: a exceção sobe e o retry do consumer chama de
 * novo mais tarde (o final `0003` aceita na 3ª). Na última, desiste: marca `PAYMENT_FAILED` com o
 * relógio da api (o fato é a api desistir), para o cliente ter resposta e o estoque ser liberado.
 */
export class ProcessOrderPayment {
  constructor(
    private readonly gateway: PaymentGateway,
    private readonly markPaymentFailed: MarkOrderPaymentFailed,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async execute(
    input: ProcessOrderPaymentInput,
  ): Promise<Either<OrderTransitionError, ProcessOrderPaymentOutcome>> {
    const { eventId, consumer, orderId } = input;

    try {
      const accepted = await this.gateway.charge({
        idempotencyKey: paymentIdempotencyKey(orderId),
        orderId,
        amountCents: input.amountCents,
        cardLast4: input.cardLast4,
      });
      this.logger.info("payment.requested", { orderId, paymentReference: accepted.reference });
      return right("requested");
    } catch (error) {
      if (!(error instanceof PaymentGatewayUnavailableError) || !input.finalAttempt) throw error;

      this.logger.warn("payment.gateway_gave_up", { orderId, err: error });
      return this.markPaymentFailed.execute({
        eventId,
        consumer,
        orderId,
        reason: GATEWAY_UNAVAILABLE_REASON,
        occurredAt: this.clock.now(),
      });
    }
  }
}
