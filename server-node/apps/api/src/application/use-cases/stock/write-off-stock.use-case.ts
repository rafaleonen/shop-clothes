import { left, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type {
  InsufficientStockError,
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockRepository } from "@/domain/repositories/stock.repository";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { updateStockWithRetry } from "./update-stock-with-retry";

export interface WriteOffStockInput {
  productId: string;
  /** Unidades perdidas (avaria, extravio, acerto de inventário). */
  quantity: number;
}

export type WriteOffStockError =
  | InvalidValueError
  | InsufficientStockError
  | StockItemNotFoundError
  | StockVersionConflictError;

/**
 * Baixa manual: tira do físico e grava um movimento ADJUST negativo. Só do disponível: o que
 * está reservado para pedidos não pode ser baixado (InsufficientStockError).
 */
export class WriteOffStock {
  constructor(
    private readonly stock: StockRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    input: WriteOffStockInput,
  ): Promise<Either<WriteOffStockError, StockItem>> {
    const quantity = Quantity.of(input.quantity);
    if (quantity.isLeft()) return left(quantity.value);

    return updateStockWithRetry(this.stock, input.productId, (item) =>
      item.writeOff(quantity.value, this.clock.now()),
    );
  }
}
