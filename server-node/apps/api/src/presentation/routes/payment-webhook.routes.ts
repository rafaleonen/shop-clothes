import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { PaymentWebhookController } from "@/presentation/controllers/payment-webhook.controller";
import {
  errorResponseSchema,
  lockTimeoutResponseSchema,
  validationErrorResponseSchema,
} from "@/presentation/schemas/error.schemas";
import {
  paymentWebhookBodySchema,
  paymentWebhookHeadersSchema,
} from "@/presentation/schemas/payment-webhook.schemas";

export interface PaymentWebhookRoutesOptions {
  controller: PaymentWebhookController;
}

/**
 * Webhook do gateway de pagamento (contracts/payment.openapi.yaml, `webhooks`). Quem chama é o
 * serviço payment, não o web.
 *
 * Sem autenticação: o simulador não assina as notificações (sem HMAC). Num gateway real, a rota
 * conferiria a assinatura do corpo antes de qualquer coisa.
 */
export const paymentWebhookRoutes: FastifyPluginAsyncZod<PaymentWebhookRoutesOptions> = async (
  app,
  { controller },
) => {
  app.post(
    "/webhooks/payments",
    {
      schema: {
        tags: ["webhooks"],
        summary: "Resultado de pagamento ou estorno, avisado pelo gateway (payment)",
        description:
          "`payment.approved` → PAID, `payment.declined` → PAYMENT_FAILED, `refund.succeeded` → REFUNDED, " +
          "com a data do gateway. Reenvios com o mesmo `Webhook-Id` são ignorados. Só 2xx confirma a entrega.",
        headers: paymentWebhookHeadersSchema,
        body: paymentWebhookBodySchema,
        response: {
          204: z.null().describe("Aplicado (ou já aplicado antes)"),
          400: validationErrorResponseSchema,
          404: errorResponseSchema.describe("Pedido inexistente"),
          409: errorResponseSchema.describe(
            "Transição inválida para o status atual do pedido, ou conflito de version (o reenvio resolve)",
          ),
          422: errorResponseSchema.describe("Dado da notificação rejeitado pelo domínio"),
          503: lockTimeoutResponseSchema,
        },
      },
    },
    (request, reply) => controller.receive(request.body, request.headers, reply),
  );
};
