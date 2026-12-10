import { left, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { UnitOfWork } from "@/application/ports/unit-of-work";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type {
  InsufficientStockError,
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { adjustStock } from "./adjust-stock";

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
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    input: WriteOffStockInput,
  ): Promise<Either<WriteOffStockError, StockItem>> {
    const quantity = Quantity.of(input.quantity);
    if (quantity.isLeft()) return left(quantity.value);

    return adjustStock(this.unitOfWork, input.productId, (item) =>
      item.writeOff(quantity.value, this.clock.now()),
    );
  }
}
