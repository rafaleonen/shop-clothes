import type { Either } from "@/core/either";
import type { OrderTransitionError, OrderTransitionOutcome } from "../order/apply-order-transition";
import type { MarkOrderPaid, MarkOrderPaidError } from "../order/mark-order-paid.use-case";
import type { MarkOrderPaymentFailed } from "../order/mark-order-payment-failed.use-case";
import type { MarkOrderRefunded } from "../order/mark-order-refunded.use-case";

/** Nome do "consumer" na inbox: a mesma notificação é aplicada uma vez por este canal. */
export const PAYMENT_WEBHOOK_CONSUMER = "webhook.payment";

interface PaymentWebhookBase {
  /** Id da notificação (UUID): chave da inbox. Reenvios da mesma notificação trazem o mesmo. */
  eventId: string;
  orderId: string;
  /** Quando o gateway processou (a hora do fato): vira a data da transição. */
  occurredAt: Date;
}

export type PaymentWebhookInput = PaymentWebhookBase &
  (
    | { type: "payment.approved"; paymentReference: string }
    // A recusa não grava referência no pedido (`markPaymentFailed` só guarda o motivo).
    | { type: "payment.declined"; reason: string }
    | { type: "refund.succeeded"; refundReference: string }
  );

export type ApplyPaymentWebhookError = OrderTransitionError | MarkOrderPaidError;

/**
 * Aplica o resultado que o gateway de pagamento avisou por webhook (`POST /webhooks/payments`):
 *
 * | Notificação        | Transição                                                       |
 * | ------------------ | --------------------------------------------------------------- |
 * | `payment.approved` | `PENDING → PAID` (`MarkOrderPaid`, com o commit do estoque)     |
 * | `payment.declined` | `PENDING → PAYMENT_FAILED` (a saga libera o estoque pelo evento)|
 * | `refund.succeeded` | `DELIVERY_FAILED → REFUNDED`                                    |
 *
 * Só despacha: inbox (reenvio da mesma notificação → `duplicate`), `already_applied`, lock
 * otimista e outbox vêm de `applyOrderTransition`, como nos consumers do RabbitMQ.
 */
export class ApplyPaymentWebhook {
  constructor(
    private readonly markPaid: MarkOrderPaid,
    private readonly markPaymentFailed: MarkOrderPaymentFailed,
    private readonly markRefunded: MarkOrderRefunded,
  ) {}

  execute(input: PaymentWebhookInput): Promise<Either<ApplyPaymentWebhookError, OrderTransitionOutcome>> {
    const trigger = {
      eventId: input.eventId,
      consumer: PAYMENT_WEBHOOK_CONSUMER,
      orderId: input.orderId,
      occurredAt: input.occurredAt,
    };

    switch (input.type) {
      case "payment.approved":
        return this.markPaid.execute({ ...trigger, paymentReference: input.paymentReference });
      case "payment.declined":
        return this.markPaymentFailed.execute({ ...trigger, reason: input.reason });
      case "refund.succeeded":
        return this.markRefunded.execute({ ...trigger, refundReference: input.refundReference });
    }
  }
}
