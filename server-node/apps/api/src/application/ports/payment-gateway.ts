/**
 * Gateway de pagamento (o serviço `payment`, contrato em contracts/payment.openapi.yaml).
 *
 * **Assíncrono.** `charge` e `refund` só *pedem*: o gateway aceita e devolve a referência, e o
 * resultado (aprovado, recusado, estornado) chega depois pelo webhook (`POST /webhooks/payments`,
 * caso de uso `ApplyPaymentWebhook`), que aplica a transição do pedido.
 *
 * Toda chamada leva uma `idempotencyKey`: repetir a mesma chave não cobra (nem estorna) de novo,
 * só devolve o mesmo recurso. É o que torna seguro chamar de novo numa mensagem reentregue.
 *
 * O que não foi aceito é lançado:
 * - `PaymentGatewayUnavailableError`: fora do ar, timeout, 5xx. Repetir mais tarde resolve.
 * - `PaymentRequestRejectedError`: 4xx (requisição fora do contrato). Repetir não muda nada.
 */
export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<PaymentAccepted>;
  refund(request: RefundRequest): Promise<PaymentAccepted>;
}

export interface ChargeRequest {
  idempotencyKey: string;
  orderId: string;
  amountCents: number;
  cardLast4: string;
}

export interface RefundRequest {
  idempotencyKey: string;
  paymentReference: string;
  amountCents: number;
}

/** O gateway aceitou o pedido. `reference`: o id do pagamento (ou do estorno) no gateway. */
export interface PaymentAccepted {
  reference: string;
}
