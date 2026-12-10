import { left, right, type Either } from "@/core/either";
import type { PaymentGateway } from "@/application/ports/payment-gateway";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import { InvalidOrderTransitionError, OrderNotFoundError } from "@/domain/errors/order.errors";
import type { OrderRepository } from "@/domain/repositories/order.repository";
import type {
  OrderTransitionError,
  OrderTransitionOutcome,
  OrderTransitionTrigger,
} from "../order/apply-order-transition";
import type { MarkOrderRefunded } from "../order/mark-order-refunded.use-case";

export type RefundOrderInput = Omit<OrderTransitionTrigger, "occurredAt">;

export const refundIdempotencyKey = (orderId: string) => `refund:${orderId}`;

/**
 * Compensação da saga quando a entrega falha (consumer `api.refund`, de `order.delivery_failed`):
 * estorna no gateway e aplica `DELIVERY_FAILED → REFUNDED` com o `processedAt` do estorno.
 *
 * O payload de order.delivery_failed não traz a referência do pagamento nem o valor, então o
 * pedido é lido antes (fora da transação; a transição confere tudo de novo). Já `REFUNDED` →
 * `already_applied`, sem chamar o gateway. Outro status → `InvalidOrderTransitionError`, também
 * sem chamar: nunca estorna o que não falhou na entrega.
 *
 * Gateway indisponível: a exceção sobe e o retry do consumer tenta de novo. Não há desistência
 * como no pagamento: o estorno é devido; esgotou, vai para a DLQ para alguém reprocessar.
 */
export class RefundOrder {
  constructor(
    private readonly orders: OrderRepository,
    private readonly gateway: PaymentGateway,
    private readonly markRefunded: MarkOrderRefunded,
  ) {}

  async execute(
    input: RefundOrderInput,
  ): Promise<Either<OrderTransitionError, OrderTransitionOutcome>> {
    const order = await this.orders.findById(input.orderId);
    if (!order) return left(new OrderNotFoundError(input.orderId));
    if (order.status === OrderStatusEnum.Refunded) return right("already_applied");
    if (order.status !== OrderStatusEnum.DeliveryFailed) {
      return left(new InvalidOrderTransitionError(order.status, OrderStatusEnum.Refunded));
    }

    const paymentReference = order.paymentReference;
    if (paymentReference === null) {
      // DELIVERY_FAILED só vem de SHIPPED, que só vem de PAID: sem referência é bug.
      throw new Error(`Pedido ${order.id} em DELIVERY_FAILED sem referência de pagamento`);
    }

    const refund = await this.gateway.refund({
      idempotencyKey: refundIdempotencyKey(order.id),
      paymentReference,
      amountCents: order.total.cents,
    });

    return this.markRefunded.execute({
      ...input,
      refundReference: refund.reference,
      occurredAt: refund.processedAt,
    });
  }
}
