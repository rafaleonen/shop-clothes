import { z } from "zod";

// `strict`: campo extra → 400 (`additionalProperties: false` no contrato).
export const createPaymentBody = z.strictObject({
  orderId: z.uuid(),
  amountCents: z.int().min(1),
  cardLast4: z.string().regex(/^[0-9]{4}$/, "4 dígitos"),
});

export const createRefundBody = z.strictObject({
  paymentId: z.string().min(1),
  amountCents: z.int().min(1),
});

export const idempotencyKeyHeader = z.string().min(1).max(255);

/** W3C traceparent (`00-<trace-id>-<parent-id>-<flags>`). Fora do formato é ignorado. */
const TRACEPARENT = /^[\da-f]{2}-[\da-f]{32}-[\da-f]{16}-[\da-f]{2}$/;

export function parseTraceparent(value: string | undefined): string | undefined {
  return value !== undefined && TRACEPARENT.test(value) ? value : undefined;
}
