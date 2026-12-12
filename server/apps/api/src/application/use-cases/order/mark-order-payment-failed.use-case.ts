import type { Either } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
  type OrderTransitionOutcome,
  type OrderTransitionTrigger,
} from "./apply-order-transition";

export interface MarkOrderPaymentFailedInput extends OrderTransitionTrigger {
  /** Motivo devolvido pelo payment (ex.: "Recusado: sem saldo"). */
  reason: string;
}

/**
 * `PENDING → PAYMENT_FAILED` (terminal): o payment recusou ou ficou fora do ar além das
 * tentativas. Grava o motivo e põe `order.payment_failed` no outbox. A liberação do estoque é a
 * compensação da saga, em outra transação: o consumer `api.stock-release` ouve esse evento
 * (ReleaseStockOnPaymentFailed).
 */
export class MarkOrderPaymentFailed {
  constructor(private readonly deps: OrderTransitionDependencies) {}

  execute(
    input: MarkOrderPaymentFailedInput,
  ): Promise<Either<OrderTransitionError, OrderTransitionOutcome>> {
    return applyOrderTransition(this.deps, input, OrderStatusEnum.PaymentFailed, (order, now) =>
      Promise.resolve(order.markPaymentFailed(input.reason, now)),
    );
  }
}
