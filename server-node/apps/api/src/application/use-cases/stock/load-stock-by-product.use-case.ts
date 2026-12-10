import { left, right, type Either } from "@/core/either";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { StockItemNotFoundError } from "@/domain/errors/stock.errors";
import type { StockRepository } from "@/domain/repositories/stock.repository";

export class LoadStockByProduct {
  constructor(private readonly stock: StockRepository) {}

  async execute({
    productId,
  }: {
    productId: string;
  }): Promise<Either<StockItemNotFoundError, StockItem>> {
    const item = await this.stock.findByProduct(productId);
    return item ? right(item) : left(new StockItemNotFoundError(productId));
  }
}
