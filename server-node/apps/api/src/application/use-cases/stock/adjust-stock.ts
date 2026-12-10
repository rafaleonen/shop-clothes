import { left, right, type Either } from "@/core/either";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import {
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";

/**
 * Ajuste manual de um saldo, com lock pessimista: trava a linha (`FOR UPDATE`), aplica `change`
 * (um método do StockItem) e grava, numa transação. Faz fila com os checkouts e a saga que
 * estejam mexendo no mesmo produto, em vez de disputar a `version` e tentar de novo.
 */
export function adjustStock<E>(
  unitOfWork: UnitOfWork,
  productId: string,
  change: (item: StockItem) => Either<E, void>,
): Promise<Either<E | StockItemNotFoundError | StockVersionConflictError, StockItem>> {
  return unitOfWork.run(async ({ stock }) => {
    const item = await stock.findByProductForUpdate(productId);
    if (!item) return left(new StockItemNotFoundError(productId));

    const changed = change(item);
    if (changed.isLeft()) return left(changed.value);

    const updated = await stock.update(item);
    if (updated.isRight()) return right(item);

    const error = updated.value;
    // Com o lock, a version não diverge: conflito = alguém escreveu sem travar (bug), volta como 409.
    if (error instanceof StockVersionConflictError) return left(error);
    // Movimento repetido só existe com pedido; um ajuste manual (ADJUST, sem pedido) nunca conflita.
    throw new RangeError(`Ajuste de estoque registrado em dobro: ${error.message}`);
  });
}
