import { left, right, type Either } from "@/core/either";
import type { Product } from "@/domain/entities/product.entity";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import type { ProductRepository } from "@/domain/repositories/product.repository";

export interface LoadProductByIdInput {
  productId: string;
}

/** Devolve também produtos inativos: a página mostra "indisponível" em vez de 404. */
export class LoadProductById {
  constructor(private readonly products: ProductRepository) {}

  async execute(input: LoadProductByIdInput): Promise<Either<ProductNotFoundError, Product>> {
    const product = await this.products.findById(input.productId);
    if (!product) return left(new ProductNotFoundError(input.productId));

    return right(product);
  }
}
