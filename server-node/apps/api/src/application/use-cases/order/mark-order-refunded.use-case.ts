import type { Either } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
  type OrderTransitionOutcome,
  type OrderTransitionTrigger,
} from "./apply-order-transition";

export interface MarkOrderRefundedInput extends OrderTransitionTrigger {
  /** Referência do estorno devolvida pelo payment. */
  refundReference: string;
}

/**
 * `DELIVERY_FAILED → REFUNDED` (terminal): o payment estornou. Fecha a compensação da saga e
 * publica `order.refunded`. Chamado pelo worker da api depois da resposta do estorno.
 */
export class MarkOrderRefunded {
  constructor(private readonly deps: OrderTransitionDependencies) {}

  execute(
    input: MarkOrderRefundedInput,
  ): Promise<Either<OrderTransitionError, OrderTransitionOutcome>> {
    return applyOrderTransition(this.deps, input, OrderStatusEnum.Refunded, (order, now) =>
      Promise.resolve(order.markRefunded(input.refundReference, now)),
    );
  }
}
