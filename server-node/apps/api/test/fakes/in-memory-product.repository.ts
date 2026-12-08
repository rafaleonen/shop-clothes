import type { Product } from "@/domain/entities/product.entity";
import type { ProductRepository } from "@/domain/repositories/product.repository";

export class InMemoryProductRepository implements ProductRepository {
  readonly items = new Map<string, Product>();

  constructor(products: Product[] = []) {
    for (const p of products) this.items.set(p.id, p);
  }

  findById(id: string): Promise<Product | null> {
    return Promise.resolve(this.items.get(id) ?? null);
  }

  findByIds(ids: string[]): Promise<Product[]> {
    // Ordem de inserção, não a dos ids: como um banco, que não garante ordem.
    return Promise.resolve(
      [...this.items.values()].filter((p) => ids.includes(p.id)),
    );
  }

  create(product: Product): Promise<void> {
    this.items.set(product.id, product);
    return Promise.resolve();
  }

  update(product: Product): Promise<void> {
    this.items.set(product.id, product);
    return Promise.resolve();
  }
}
