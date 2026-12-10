import type { FastifyReply } from "fastify";
import type { LoadStockByProduct } from "@/application/use-cases/stock/load-stock-by-product.use-case";
import type { LoadStockByProducts } from "@/application/use-cases/stock/load-stock-by-products.use-case";
import type { LoadStockMovements } from "@/application/use-cases/stock/load-stock-movements.use-case";
import type { RestockProduct } from "@/application/use-cases/stock/restock-product.use-case";
import type { WriteOffStock } from "@/application/use-cases/stock/write-off-stock.use-case";
import { handleDomainError } from "@/presentation/errors/error-handler";
import { presentPage } from "@/presentation/presenters/page.presenter";
import { StockPresenter } from "@/presentation/presenters/stock.presenter";
import type {
  ListStockMovementsQuery,
  ListStockQuery,
  StockAdjustmentBody,
  StockProductParams,
} from "@/presentation/schemas/stock.schemas";

export interface StockUseCases {
  findByProduct: LoadStockByProduct;
  findByProducts: LoadStockByProducts;
  movements: LoadStockMovements;
  restock: RestockProduct;
  writeOff: WriteOffStock;
}

/** Traduz HTTP ↔ caso de uso; `left` vira resposta de erro pelo `kind` do DomainError. */
export class StockController {
  constructor(private readonly useCases: StockUseCases) {}

  async list({ productIds }: ListStockQuery) {
    const items = await this.useCases.findByProducts.execute({ productIds });
    return items.map((item) => StockPresenter.toHttp(item));
  }

  async findByProduct({ productId }: StockProductParams, reply: FastifyReply) {
    const result = await this.useCases.findByProduct.execute({ productId });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return StockPresenter.toHttp(result.value);
  }

  async movements(
    { productId }: StockProductParams,
    { cursor, pageSize }: ListStockMovementsQuery,
    reply: FastifyReply,
  ) {
    const result = await this.useCases.movements.execute({
      productId,
      pageSize,
      ...(cursor !== undefined && { cursor }),
    });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return presentPage(result.value, pageSize, (movement) => StockPresenter.movementToHttp(movement));
  }

  async restock({ productId }: StockProductParams, { quantity }: StockAdjustmentBody, reply: FastifyReply) {
    const result = await this.useCases.restock.execute({ productId, quantity });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return StockPresenter.toHttp(result.value);
  }

  async writeOff({ productId }: StockProductParams, { quantity }: StockAdjustmentBody, reply: FastifyReply) {
    const result = await this.useCases.writeOff.execute({ productId, quantity });
    if (result.isLeft()) return handleDomainError(result.value, reply);

    return StockPresenter.toHttp(result.value);
  }
}
