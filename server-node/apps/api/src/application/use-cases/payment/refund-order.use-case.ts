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

export type RefundOrderInput = Omit<OrderTransitionTrigger, "occurredAt">;

/** `requested`: o gateway aceitou o estorno; `REFUNDED` chega pelo webhook. */
export type RefundOrderOutcome = "requested" | OrderTransitionOutcome;

export const refundIdempotencyKey = (orderId: string) => `refund:${orderId}`;

/**
 * Compensação da saga quando a entrega falha (consumer `api.refund`, de `order.delivery_failed`):
 * pede o estorno ao gateway. O payment é assíncrono: o `refund.succeeded` chega pelo webhook, e
 * `ApplyPaymentWebhook` aplica `DELIVERY_FAILED → REFUNDED` com o `processedAt` do estorno.
 *
 * O payload de order.delivery_failed não traz a referência do pagamento nem o valor, então o
 * pedido é lido antes. Já `REFUNDED` → `already_applied`, sem chamar o gateway. Outro status →
 * `InvalidOrderTransitionError`, também sem chamar: nunca estorna o que não falhou na entrega.
 *
 * É seguro repetir: a idempotency key (`refund:{orderId}`) devolve o mesmo estorno.
 * Gateway indisponível: a exceção sobe e o retry do consumer tenta de novo. Não há desistência
 * como no pagamento: o estorno é devido; esgotou, vai para a DLQ para alguém reprocessar.
 */
export class RefundOrder {
  constructor(
    private readonly orders: OrderRepository,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(
    input: RefundOrderInput,
  ): Promise<Either<OrderTransitionError, RefundOrderOutcome>> {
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

    await this.gateway.refund({
      idempotencyKey: refundIdempotencyKey(order.id),
      paymentReference,
      amountCents: order.total.cents,
    });
    return right("requested");
  }
}
