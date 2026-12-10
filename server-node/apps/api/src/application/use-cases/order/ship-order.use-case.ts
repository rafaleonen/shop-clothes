import type { Either } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
  type OrderTransitionOutcome,
  type OrderTransitionTrigger,
} from "./apply-order-transition";

export type ShipOrderInput = OrderTransitionTrigger;

/** `PAID → SHIPPED`: o delivery despachou (`delivery.shipped`). Publica `order.shipped`. */
export class ShipOrder {
  constructor(private readonly deps: OrderTransitionDependencies) {}

  execute(input: ShipOrderInput): Promise<Either<OrderTransitionError, OrderTransitionOutcome>> {
    return applyOrderTransition(this.deps, input, OrderStatusEnum.Shipped, (order, now) =>
      Promise.resolve(order.ship(now)),
    );
  }
}
