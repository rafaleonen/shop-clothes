import { z } from "zod";

/**
 * Notificação do gateway de pagamento (`WebhookEvent` em contracts/payment.openapi.yaml).
 * Objetos soltos (`looseObject`): é um provedor externo, campo novo do lado de lá não pode
 * derrubar a entrega. Só o que a api usa é exigido.
 */
const paymentDataSchema = z.looseObject({
  id: z.string().min(1).describe("Referência do pagamento no gateway"),
  orderId: z.uuid(),
  processedAt: z.iso.datetime(),
});

const refundDataSchema = z.looseObject({
  id: z.string().min(1).describe("Referência do estorno no gateway"),
  paymentId: z.string().min(1),
  orderId: z.uuid(),
  processedAt: z.iso.datetime(),
});

export const paymentWebhookBodySchema = z.discriminatedUnion("type", [
  z.looseObject({
    id: z.string().min(1),
    type: z.literal("payment.approved"),
    occurredAt: z.iso.datetime(),
    data: paymentDataSchema.extend({ status: z.literal("APPROVED") }),
  }),
  z.looseObject({
    id: z.string().min(1),
    type: z.literal("payment.declined"),
    occurredAt: z.iso.datetime(),
    data: paymentDataSchema.extend({ status: z.literal("DECLINED"), reason: z.string().min(1) }),
  }),
  z.looseObject({
    id: z.string().min(1),
    type: z.literal("refund.succeeded"),
    occurredAt: z.iso.datetime(),
    data: refundDataSchema.extend({ status: z.literal("SUCCEEDED") }),
  }),
]);

/** `looseObject`: os demais headers (content-type, traceparent...) passam intactos. */
export const paymentWebhookHeadersSchema = z.looseObject({
  "webhook-id": z
    .string()
    .min(1)
    .max(255)
    .describe("Id da notificação (igual ao `id` do corpo). Reenvios trazem o mesmo: chave de deduplicação."),
});

export type PaymentWebhookBody = z.infer<typeof paymentWebhookBodySchema>;
export type PaymentWebhookHeaders = z.infer<typeof paymentWebhookHeadersSchema>;
