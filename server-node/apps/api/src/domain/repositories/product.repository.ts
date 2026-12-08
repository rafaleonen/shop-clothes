import type { Product } from "@/domain/entities/product.entity";

export interface ProductRepository {
  findById(id: string): Promise<Product | null>;
  findByIds(ids: string[]): Promise<Product[]>;
  /** Insere um produto novo. */
  create(product: Product): Promise<void>;
  /** Atualiza um produto existente. */
  update(product: Product): Promise<void>;
}
