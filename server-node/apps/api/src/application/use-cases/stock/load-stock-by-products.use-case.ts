import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { StockRepository } from "@/domain/repositories/stock.repository";

/**
 * Saldos de vários produtos de uma vez (ex.: a tela de um pedido, uma página do catálogo).
 * Na ordem dos ids pedidos, sem repetir; produtos sem estoque ficam de fora.
 */
export class LoadStockByProducts {
  constructor(private readonly stock: StockRepository) {}

  async execute({ productIds }: { productIds: readonly string[] }): Promise<StockItem[]> {
    const unique = [...new Set(productIds)];
    if (unique.length === 0) return [];

    const found = await this.stock.findByProducts(unique);
    const byProduct = new Map(found.map((item) => [item.productId, item]));
    return unique.flatMap((id) => byProduct.get(id) ?? []);
  }
}
