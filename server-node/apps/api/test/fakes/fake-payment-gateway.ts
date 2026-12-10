import type {
  ChargeRequest,
  ChargeResult,
  PaymentGateway,
  RefundRequest,
  RefundResult,
} from "@/application/ports/payment-gateway";

type Respond<Req, Res> = (request: Req) => Res | Promise<Res>;

/**
 * Gateway em memória. Responde com o que o teste configurar (padrão: aprova / estorna com
 * `processedAt` fixo) e registra as chamadas. Para simular indisponibilidade, configure uma
 * resposta que lança (`throw new PaymentGatewayUnavailableError(...)`).
 */
export class FakePaymentGateway implements PaymentGateway {
  static readonly PROCESSED_AT = new Date("2026-01-01T09:59:30Z");

  readonly charges: ChargeRequest[] = [];
  readonly refunds: RefundRequest[] = [];

  onCharge: Respond<ChargeRequest, ChargeResult> = () => ({
    status: "approved",
    reference: "pay-1",
    processedAt: FakePaymentGateway.PROCESSED_AT,
  });

  onRefund: Respond<RefundRequest, RefundResult> = () => ({
    reference: "refund-1",
    processedAt: FakePaymentGateway.PROCESSED_AT,
  });

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    this.charges.push(request);
    return this.onCharge(request);
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    this.refunds.push(request);
    return this.onRefund(request);
  }
}
