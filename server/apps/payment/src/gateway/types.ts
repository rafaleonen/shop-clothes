export type PaymentStatus = "PENDING" | "APPROVED" | "DECLINED";
export type RefundStatus = "PENDING" | "SUCCEEDED";

/** Formato do contrato (`Payment` em contracts/payment.openapi.yaml). Datas em ISO 8601. */
export interface Payment {
  id: string;
  orderId: string;
  status: PaymentStatus;
  reason?: string;
  amountCents: number;
  createdAt: string;
  processedAt?: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  /** O pedido do pagamento estornado: o webhook leva sem a api precisar buscar pela referência. */
  orderId: string;
  status: RefundStatus;
  amountCents: number;
  createdAt: string;
  processedAt?: string;
}

export interface CreatePaymentInput {
  orderId: string;
  amountCents: number;
  cardLast4: string;
}

export interface CreateRefundInput {
  paymentId: string;
  amountCents: number;
}

export type WebhookEventType = "payment.approved" | "payment.declined" | "refund.succeeded";

/** Corpo do webhook (`WebhookEvent` no contrato). */
export type WebhookEvent =
  | { id: string; type: "payment.approved" | "payment.declined"; occurredAt: string; data: Payment }
  | { id: string; type: "refund.succeeded"; occurredAt: string; data: Refund };

/** Quem entrega o webhook. `send` não espera a entrega: as tentativas seguem em segundo plano. */
export interface WebhookNotifier {
  send(event: WebhookEvent, traceparent?: string): void;
}
