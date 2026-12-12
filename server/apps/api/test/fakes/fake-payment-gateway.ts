import type {
  ChargeRequest,
  PaymentAccepted,
  PaymentGateway,
  RefundRequest,
} from "@/application/ports/payment-gateway";

type Respond<Req, Res> = (request: Req) => Res | Promise<Res>;

/**
 * Gateway em memória. Responde com o que o teste configurar (padrão: aceita, com as referências
 * `pay-1` / `refund-1`) e registra as chamadas. Para simular indisponibilidade, configure uma
 * resposta que lança (`throw new PaymentGatewayUnavailableError(...)`).
 */
export class FakePaymentGateway implements PaymentGateway {
  readonly charges: ChargeRequest[] = [];
  readonly refunds: RefundRequest[] = [];

  onCharge: Respond<ChargeRequest, PaymentAccepted> = () => ({ reference: "pay-1" });

  onRefund: Respond<RefundRequest, PaymentAccepted> = () => ({ reference: "refund-1" });

  async charge(request: ChargeRequest): Promise<PaymentAccepted> {
    this.charges.push(request);
    return this.onCharge(request);
  }

  async refund(request: RefundRequest): Promise<PaymentAccepted> {
    this.refunds.push(request);
    return this.onRefund(request);
  }
}
