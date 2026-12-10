/**
 * Gateway de pagamento (o serviço `payment`, contrato em contracts/payment.openapi.yaml).
 *
 * Toda chamada leva uma `idempotencyKey`: repetir a mesma chave devolve o mesmo resultado sem
 * cobrar (ou estornar) de novo. É o que torna seguro chamar de novo numa mensagem reentregue.
 *
 * Recusa é resultado (`declined`), não erro. O que não foi processado é lançado:
 * - `PaymentGatewayUnavailableError`: fora do ar, timeout, 5xx. Repetir mais tarde resolve.
 * - `PaymentRequestRejectedError`: 4xx (requisição fora do contrato). Repetir não muda nada.
 */
export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<ChargeResult>;
  refund(request: RefundRequest): Promise<RefundResult>;
}

export interface ChargeRequest {
  idempotencyKey: string;
  orderId: string;
  amountCents: number;
  cardLast4: string;
}

/** `processedAt`: quando o gateway processou (a hora do fato, gravada na transição). */
export type ChargeResult =
  | { status: "approved"; reference: string; processedAt: Date }
  | { status: "declined"; reference: string; reason: string; processedAt: Date };

export interface RefundRequest {
  idempotencyKey: string;
  paymentReference: string;
  amountCents: number;
}

export interface RefundResult {
  reference: string;
  processedAt: Date;
}
