import type { FastifyReply } from "fastify";
import type {
  ApplyPaymentWebhook,
  PaymentWebhookInput,
} from "@/application/use-cases/payment/apply-payment-webhook.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import type {
  PaymentWebhookBody,
  PaymentWebhookHeaders,
} from "@/presentation/schemas/payment-webhook.schemas";
import { webhookEventId } from "@/presentation/webhooks/webhook-event-id";

/**
 * Recebe as notificações do gateway de pagamento. Contrato com o gateway: só 2xx confirma a
 * entrega; qualquer outro status (ou timeout) faz ele reenviar depois.
 *
 * - aplicado, duplicata ou já aplicado → 204 (não reenvie);
 * - `left` → status pelo `kind` (404 pedido inexistente, 409 transição inválida ou conflito de
 *   version). O gateway reenvia; o conflito de version resolve sozinho, os outros ficam no log
 *   até o gateway desistir.
 */
export class PaymentWebhookController {
  constructor(private readonly applyWebhook: ApplyPaymentWebhook) {}

  async receive(body: PaymentWebhookBody, headers: PaymentWebhookHeaders, reply: FastifyReply) {
    const result = await this.applyWebhook.execute(toInput(body, webhookEventId("payment", headers["webhook-id"])));
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return reply.status(204).send();
  }
}

function toInput(body: PaymentWebhookBody, eventId: string): PaymentWebhookInput {
  const base = { eventId, orderId: body.data.orderId, occurredAt: new Date(body.occurredAt) };
  switch (body.type) {
    case "payment.approved":
      return { ...base, type: body.type, paymentReference: body.data.id };
    case "payment.declined":
      return { ...base, type: body.type, reason: body.data.reason };
    case "refund.succeeded":
      return { ...base, type: body.type, refundReference: body.data.id };
  }
}
