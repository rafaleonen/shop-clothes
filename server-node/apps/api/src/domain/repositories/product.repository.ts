import type { Either } from "@/core/either";
import type { Product } from "@/domain/entities/product.entity";
import type { CategoryNotFoundError } from "@/domain/errors/category.errors";
import type { SkuAlreadyInUseError } from "@/domain/errors/product.errors";
import type { Sku } from "@/domain/value-objects/sku.vo";

/** O que pode dar errado ao gravar um produto por causa de outra escrita concorrente. */
export type ProductWriteError = SkuAlreadyInUseError | CategoryNotFoundError;

export interface ProductRepository {
  findById(id: string): Promise<Product | null>;
  /** Sem ordem garantida (como um `WHERE id IN (...)`); ids inexistentes são ignorados. */
  findByIds(ids: string[]): Promise<Product[]>;
  /** Recebe o VO (já normalizado em maiúsculas), igual ao que está gravado. */
  findBySku(sku: Sku): Promise<Product | null>;
  /**
   * Insere um produto novo. O caso de uso confere o SKU (findBySku) e a categoria antes, mas
   * uma requisição concorrente pode mudar isso entre a checagem e a escrita. O banco decide:
   * - SKU repetido → SkuAlreadyInUseError;
   * - categoria inexistente (ex.: apagada nesse meio-tempo) → CategoryNotFoundError.
   */
  create(product: Product): Promise<Either<ProductWriteError, void>>;
  /** Atualiza um produto existente (mesmas regras do create, ex.: changeCategory). */
  update(product: Product): Promise<Either<ProductWriteError, void>>;
}
