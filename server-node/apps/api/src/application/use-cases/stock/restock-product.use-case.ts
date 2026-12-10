import { left, right, type Either } from "@/core/either";
import type { Clock } from "@/application/ports/clock";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type {
  StockItemNotFoundError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type { StockRepository } from "@/domain/repositories/stock.repository";
import { Quantity } from "@/domain/value-objects/quantity.vo";
import { updateStockWithRetry } from "./update-stock-with-retry";

export interface RestockProductInput {
  productId: string;
  /** Unidades que entraram no armazém (compra, devolução). */
  quantity: number;
}

export type RestockProductError =
  | InvalidValueError
  | StockItemNotFoundError
  | StockVersionConflictError;

/** Entrada de mercadoria: soma ao físico e grava um movimento ADJUST positivo. */
export class RestockProduct {
  constructor(
    private readonly stock: StockRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    input: RestockProductInput,
  ): Promise<Either<RestockProductError, StockItem>> {
    const quantity = Quantity.of(input.quantity);
    if (quantity.isLeft()) return left(quantity.value);

    return updateStockWithRetry(this.stock, input.productId, (item) => {
      item.restock(quantity.value, this.clock.now());
      return right(undefined);
    });
  }
}
