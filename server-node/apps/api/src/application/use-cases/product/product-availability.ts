import type { Product } from "@/domain/entities/product.entity";
import type { StockRepository } from "@/domain/repositories/stock.repository";

/**
 * O produto com a disponibilidade pública: só "tem ou não tem". Quantidades (físico, reservado)
 * ficam no `GET /stock`, do painel.
 */
export interface ProductWithAvailability {
  product: Product;
  /** À venda e com saldo disponível (físico − reservado) > 0. Sem linha em `stock` = false. */
  inStock: boolean;
}

/**
 * Junta a disponibilidade a uma lista de produtos com uma consulta só ao estoque. Leitura sem
 * lock: é uma foto do momento, a garantia de saldo é a reserva no checkout.
 */
export async function withAvailability(
  stock: StockRepository,
  products: readonly Product[],
): Promise<ProductWithAvailability[]> {
  if (products.length === 0) return [];

  const items = await stock.findByProducts(products.map((product) => product.id));
  const available = new Map(items.map((item) => [item.productId, item.available.value]));

  return products.map((product) => ({
    product,
    inStock: product.isActive && (available.get(product.id) ?? 0) > 0,
  }));
}

/** `withAvailability` para um produto só. */
export async function withAvailabilityOf(
  stock: StockRepository,
  product: Product,
): Promise<ProductWithAvailability> {
  const item = await stock.findByProduct(product.id);
  return { product, inStock: product.isActive && (item?.available.value ?? 0) > 0 };
}
