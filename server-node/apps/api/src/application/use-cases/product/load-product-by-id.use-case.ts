import { left, right, type Either } from "@/core/either";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import type { StockRepository } from "@/domain/repositories/stock.repository";
import {
  withAvailabilityOf,
  type ProductWithAvailability,
} from "./product-availability";

export interface LoadProductByIdInput {
  productId: string;
}

/** Devolve também produtos inativos: a página mostra "indisponível" em vez de 404. */
export class LoadProductById {
  constructor(
    private readonly products: ProductRepository,
    private readonly stock: StockRepository,
  ) {}

  async execute(
    input: LoadProductByIdInput,
  ): Promise<Either<ProductNotFoundError, ProductWithAvailability>> {
    const product = await this.products.findById(input.productId);
    if (!product) return left(new ProductNotFoundError(input.productId));

    return right(await withAvailabilityOf(this.stock, product));
  }
}
