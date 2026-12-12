import type { Either } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
  type OrderTransitionOutcome,
  type OrderTransitionTrigger,
} from "./apply-order-transition";

export type DeliverOrderInput = OrderTransitionTrigger;

/** `SHIPPED → DELIVERED` (terminal): o delivery entregou (`delivery.delivered`). Publica `order.delivered`. */
export class DeliverOrder {
  constructor(private readonly deps: OrderTransitionDependencies) {}

  execute(input: DeliverOrderInput): Promise<Either<OrderTransitionError, OrderTransitionOutcome>> {
    return applyOrderTransition(this.deps, input, OrderStatusEnum.Delivered, (order, now) =>
      Promise.resolve(order.deliver(now)),
    );
  }
}
