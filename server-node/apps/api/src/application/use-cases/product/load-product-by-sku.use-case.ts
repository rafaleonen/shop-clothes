import { left, right, type Either } from "@/core/either";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import type { StockRepository } from "@/domain/repositories/stock.repository";
import { Sku } from "@/domain/value-objects/sku.vo";
import {
  withAvailabilityOf,
  type ProductWithAvailability,
} from "./product-availability";

export interface LoadProductBySkuInput {
  sku: string;
}

export class LoadProductBySku {
  constructor(
    private readonly products: ProductRepository,
    private readonly stock: StockRepository,
  ) {}

  async execute(
    input: LoadProductBySkuInput,
  ): Promise<Either<ProductNotFoundError, ProductWithAvailability>> {
    // O VO normaliza ("cam-001" → "CAM-001"). SKU malformado simplesmente não existe: 404.
    const sku = Sku.of(input.sku);
    if (sku.isLeft()) return left(new ProductNotFoundError(input.sku));

    const product = await this.products.findBySku(sku.value);
    if (!product) return left(new ProductNotFoundError(sku.value.value));

    return right(await withAvailabilityOf(this.stock, product));
  }
}
