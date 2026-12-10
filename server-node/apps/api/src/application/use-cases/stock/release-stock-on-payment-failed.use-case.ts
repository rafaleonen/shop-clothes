import { left, right, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import {
  StockMovementAlreadyRecordedError,
  type StockVersionConflictError,
  type InvalidStockOperationError,
} from "@/domain/errors/stock.errors";
import type { StockAllocationService } from "@/domain/services/stock-allocation.service";

export interface ReleaseStockOnPaymentFailedInput {
  /** eventId do order.payment_failed (messageId no RabbitMQ). Chave da inbox. */
  eventId: string;
  /** Quem está processando (o nome da fila): a inbox deduplica por (eventId, consumer). */
  consumer: string;
  orderId: string;
}

/** `already_released`: mensagem repetida; nada mudou. */
export type ReleaseStockOutcome = "released" | "already_released";

export type ReleaseStockOnPaymentFailedError =
  | OrderNotFoundError
  | InvalidStockOperationError
  | StockVersionConflictError;

/**
 * Compensação da saga: o pagamento foi recusado, então as reservas do pedido voltam ao disponível.
 *
 * Idempotente (a entrega é at-least-once) pela inbox: o registro (eventId, consumer) é gravado
 * na mesma transação da liberação. Se já existe, a mensagem é duplicata e nada muda; se a
 * liberação falhar, o rollback desfaz o registro e a próxima entrega processa de novo.
 *
 * A unique dos movimentos (pedido, produto, tipo) continua como última barreira: um segundo
 * evento *diferente* para o mesmo pedido (bug no publisher) não libera o estoque duas vezes.
 *
 * Os saldos são travados (lock pessimista, como no checkout): a liberação faz fila com os
 * checkouts dos mesmos produtos em vez de disputar a `version`. Um conflito de version só vem de
 * uma escrita sem lock (bug); ele volta como `left` e o retry do consumer processa de novo.
 */
export class ReleaseStockOnPaymentFailed {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly allocation: StockAllocationService,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async execute(
    input: ReleaseStockOnPaymentFailedInput,
  ): Promise<Either<ReleaseStockOnPaymentFailedError, ReleaseStockOutcome>> {
    const ctx = { eventId: input.eventId, orderId: input.orderId };

    const result = await this.releaseOnce(input);

    if (result.isRight()) {
      if (result.value === "released") {
        this.logger.info("stock.released", ctx);
      } else {
        this.logger.debug("stock.release_duplicate_ignored", ctx);
      }
      return result;
    }

    // Outro evento já liberou este pedido: o trabalho está feito (e a transação foi desfeita).
    if (result.value instanceof StockMovementAlreadyRecordedError) {
      this.logger.warn("stock.release_already_recorded", ctx);
      return right("already_released");
    }
    return left(result.value);
  }

  /** Numa transação: qualquer `left` desfaz tudo, inclusive o registro na inbox. */
  private releaseOnce(input: ReleaseStockOnPaymentFailedInput) {
    return this.unitOfWork.run(
      async ({
        inbox,
        orders,
        stock,
      }): Promise<
        Either<
          | ReleaseStockOnPaymentFailedError
          | StockMovementAlreadyRecordedError,
          ReleaseStockOutcome
        >
      > => {
        const now = this.clock.now();

        const isNew = await inbox.register({
          messageId: input.eventId,
          consumer: input.consumer,
          processedAt: now,
        });
        if (!isNew) return right("already_released");

        const order = await orders.findById(input.orderId);
        if (!order) return left(new OrderNotFoundError(input.orderId));

        // Lock pessimista, na mesma ordem (product_id) do checkout: sem deadlock entre os dois.
        const stockItems = await stock.findByProductsForUpdate(
          order.items.map((item) => item.productId),
        );
        const released = this.allocation.release(order, stockItems, now);
        if (released.isLeft()) return left(released.value);

        for (const stockItem of stockItems) {
          const updated = await stock.update(stockItem);
          if (updated.isLeft()) return left(updated.value);
        }
        return right("released");
      },
    );
  }
}
