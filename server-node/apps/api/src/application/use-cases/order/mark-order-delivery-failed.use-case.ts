import type { Either } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
  type OrderTransitionOutcome,
  type OrderTransitionTrigger,
} from "./apply-order-transition";

export interface MarkOrderDeliveryFailedInput extends OrderTransitionTrigger {
  /** Motivo informado pelo delivery (ex.: "Destinatário ausente"). */
  reason: string;
}

/**
 * `SHIPPED → DELIVERY_FAILED`: a entrega falhou depois do envio (`delivery.failed`). Publica
 * `order.delivery_failed`, que dispara a compensação da saga: o estorno no payment, que termina
 * em MarkOrderRefunded.
 */
export class MarkOrderDeliveryFailed {
  constructor(private readonly deps: OrderTransitionDependencies) {}

  execute(
    input: MarkOrderDeliveryFailedInput,
  ): Promise<Either<OrderTransitionError, OrderTransitionOutcome>> {
    return applyOrderTransition(this.deps, input, OrderStatusEnum.DeliveryFailed, (order, now) =>
      Promise.resolve(order.markDeliveryFailed(input.reason, now)),
    );
  }
}
