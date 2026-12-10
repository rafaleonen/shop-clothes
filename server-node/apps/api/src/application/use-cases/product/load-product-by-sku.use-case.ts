import { left, right, type Either } from "@/core/either";
import type { Product } from "@/domain/entities/product.entity";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import type { ProductRepository } from "@/domain/repositories/product.repository";
import { Sku } from "@/domain/value-objects/sku.vo";

export interface LoadProductBySkuInput {
  sku: string;
}

export class LoadProductBySku {
  constructor(private readonly products: ProductRepository) {}

  async execute(input: LoadProductBySkuInput): Promise<Either<ProductNotFoundError, Product>> {
    // O VO normaliza ("cam-001" → "CAM-001"). SKU malformado simplesmente não existe: 404.
    const sku = Sku.of(input.sku);
    if (sku.isLeft()) return left(new ProductNotFoundError(input.sku));

    const product = await this.products.findBySku(sku.value);
    if (!product) return left(new ProductNotFoundError(sku.value.value));

    return right(product);
  }
}
