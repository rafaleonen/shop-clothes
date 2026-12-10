import type { Payment, Refund } from "./types";

/**
 * Estado do gateway em memória: reiniciar o processo perde tudo (é um simulador).
 * Guarda e devolve cópias, para ninguém alterar o "banco" sem passar por `save`.
 */
export class InMemoryGatewayStore {
  private readonly payments = new Map<string, Payment>();
  private readonly refunds = new Map<string, Refund>();
  /** paymentId → refundId: um estorno (total) por pagamento. */
  private readonly refundByPayment = new Map<string, string>();

  savePayment(payment: Payment): void {
    this.payments.set(payment.id, { ...payment });
  }

  findPayment(id: string): Payment | null {
    const payment = this.payments.get(id);
    return payment ? { ...payment } : null;
  }

  saveRefund(refund: Refund): void {
    this.refunds.set(refund.id, { ...refund });
    this.refundByPayment.set(refund.paymentId, refund.id);
  }

  findRefund(id: string): Refund | null {
    const refund = this.refunds.get(id);
    return refund ? { ...refund } : null;
  }

  findRefundByPayment(paymentId: string): Refund | null {
    const refundId = this.refundByPayment.get(paymentId);
    return refundId === undefined ? null : this.findRefund(refundId);
  }
}
