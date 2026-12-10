/**
 * O gateway de pagamento não processou a requisição: fora do ar, timeout ou 5xx. Nada foi
 * cobrado (ou, se foi, a idempotency key devolve o mesmo resultado na próxima tentativa).
 *
 * Erro técnico transitório, como o LockTimeoutError: lançado, não `left`. Num consumer, faz a
 * mensagem voltar pelo retry com atraso.
 */
export class PaymentGatewayUnavailableError extends Error {
  override readonly name = "PaymentGatewayUnavailableError";
}

/**
 * O gateway recusou a requisição em si (4xx: corpo fora do contrato, idempotency key reusada
 * com outro corpo, pagamento inexistente no estorno). Não é recusa do cartão (essa é resultado):
 * é um bug de um dos lados, e repetir não muda nada.
 */
export class PaymentRequestRejectedError extends Error {
  override readonly name = "PaymentRequestRejectedError";

  constructor(
    message: string,
    readonly status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
