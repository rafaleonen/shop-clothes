import { left, right, type Either } from "@/core/either";
import { OrderStatusEnum } from "@/domain/enums/order.enums";
import type {
  InvalidStockOperationError,
  StockMovementAlreadyRecordedError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockAllocationService } from "@/domain/services/stock-allocation.service";
import {
  applyOrderTransition,
  type OrderTransitionDependencies,
  type OrderTransitionError,
  type OrderTransitionOutcome,
  type OrderTransitionTrigger,
} from "./apply-order-transition";

export interface MarkOrderPaidInput extends OrderTransitionTrigger {
  /** Referência do pagamento devolvida pelo gateway (payment). */
  paymentReference: string;
}

export type MarkOrderPaidError =
  | OrderTransitionError
  | InvalidStockOperationError
  | StockVersionConflictError
  | StockMovementAlreadyRecordedError;

/**
 * `PENDING → PAID`: o payment aprovou. Na mesma transação, as reservas do pedido viram saída
 * física (`COMMIT`: físico e reservado diminuem juntos; o disponível não muda) e `order.paid`
 * vai para o outbox (best-sellers, delivery e notifications ouvem).
 *
 * Chamado pelo worker da api depois da resposta do payment. Os saldos são travados como no
 * checkout (lock pessimista, em ordem de product_id).
 */
export class MarkOrderPaid {
  constructor(
    private readonly deps: OrderTransitionDependencies,
    private readonly allocation: StockAllocationService,
  ) {}

  execute(input: MarkOrderPaidInput): Promise<Either<MarkOrderPaidError, OrderTransitionOutcome>> {
    return applyOrderTransition(
      this.deps,
      input,
      OrderStatusEnum.Paid,
      async (order, now, { stock }): Promise<Either<MarkOrderPaidError, void>> => {
      const paid = order.markPaid(input.paymentReference, now);
      if (paid.isLeft()) return left(paid.value);

      const stockItems = await stock.findByProductsForUpdate(order.items.map((item) => item.productId));
      const committed = this.allocation.commit(order, stockItems, now);
      if (committed.isLeft()) return left(committed.value);

      for (const stockItem of stockItems) {
        const updated = await stock.update(stockItem);
        if (updated.isLeft()) return left(updated.value);
      }
      return right(undefined);
      },
    );
  }
}
