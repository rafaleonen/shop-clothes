import { left, right, type Either } from "@/core/either";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import {
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockRepository } from "@/domain/repositories/stock.repository";

/**
 * Tentativas seguidas quando outro processo (um checkout, os workers) altera o mesmo saldo entre
 * a leitura e a escrita (lock otimista). Cada tentativa recarrega o saldo.
 */
export const MAX_STOCK_UPDATE_ATTEMPTS = 3;

/**
 * Carrega o saldo, aplica `change` (um método do StockItem) e grava, repetindo do zero num
 * conflito de versão. Para ajustes manuais, que só tocam um agregado: o `update` já grava saldo
 * e movimentos juntos, sem UnitOfWork.
 */
export async function updateStockWithRetry<E>(
  stock: StockRepository,
  productId: string,
  change: (item: StockItem) => Either<E, void>,
): Promise<Either<E | StockItemNotFoundError | StockVersionConflictError, StockItem>> {
  for (let attempt = 1; ; attempt++) {
    const item = await stock.findByProduct(productId);
    if (!item) return left(new StockItemNotFoundError(productId));

    const changed = change(item);
    if (changed.isLeft()) return left(changed.value);

    const updated = await stock.update(item);
    if (updated.isRight()) return right(item);

    const error = updated.value;
    if (!(error instanceof StockVersionConflictError)) {
      // Movimento repetido só existe com pedido; um ajuste manual (ADJUST, sem pedido) nunca conflita.
      throw new RangeError(`Ajuste de estoque registrado em dobro: ${error.message}`);
    }
    if (attempt >= MAX_STOCK_UPDATE_ATTEMPTS) return left(error);
  }
}
