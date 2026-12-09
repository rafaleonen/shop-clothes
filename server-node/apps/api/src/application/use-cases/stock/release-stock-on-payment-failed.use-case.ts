import { left, right, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { Logger } from "@/application/ports/logger";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import { OrderNotFoundError } from "@/domain/errors/order.errors";
import {
  StockMovementAlreadyRecordedError,
  StockVersionConflictError,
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
 * Tentativas seguidas quando outro processo altera o mesmo saldo entre a leitura e a escrita
 * (lock otimista). Cada tentativa recarrega o estoque numa transação nova.
 */
export const MAX_RELEASE_ATTEMPTS = 3;

/**
 * Compensação da saga: o pagamento foi recusado, então as reservas do pedido voltam ao disponível.
 *
 * Idempotente (a entrega é at-least-once) pela inbox: o registro (eventId, consumer) é gravado
 * na mesma transação da liberação. Se já existe, a mensagem é duplicata e nada muda; se a
 * liberação falhar, o rollback desfaz o registro e a próxima entrega processa de novo.
 *
 * A unique dos movimentos (pedido, produto, tipo) continua como última barreira: um segundo
 * evento *diferente* para o mesmo pedido (bug no publisher) não libera o estoque duas vezes.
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

    for (let attempt = 1; ; attempt++) {
      const result = await this.releaseOnce(input);

      if (result.isRight()) {
        if (result.value === "released") {
          this.logger.info("stock.released", ctx);
        } else {
          this.logger.debug("stock.release_duplicate_ignored", ctx);
        }
        return result;
      }

      const error = result.value;
      // Outro evento já liberou este pedido: o trabalho está feito (e a transação foi desfeita).
      if (error instanceof StockMovementAlreadyRecordedError) {
        this.logger.warn("stock.release_already_recorded", ctx);
        return right("already_released");
      }
      if (
        error instanceof StockVersionConflictError &&
        attempt < MAX_RELEASE_ATTEMPTS
      ) {
        this.logger.debug("stock.release_version_conflict", {
          ...ctx,
          attempt,
        });
        continue;
      }
      return left(error);
    }
  }

  /** Uma tentativa, numa transação: qualquer `left` desfaz tudo, inclusive o registro na inbox. */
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

        const stockItems = await stock.findByProducts(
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
