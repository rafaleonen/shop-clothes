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
 * A disponibilidade de um produto (detalhe do catálogo: `GET /products/:id` e `/sku/:sku`).
 * Leitura sem lock: é uma foto do momento, a garantia de saldo é a reserva no checkout. A
 * listagem não passa por aqui: o `inStock` dela vem do LEFT JOIN do repositório (`withStock`).
 */
export async function withAvailabilityOf(
  stock: StockRepository,
  product: Product,
): Promise<ProductWithAvailability> {
  const item = await stock.findByProduct(product.id);
  return { product, inStock: product.isActive && (item?.available.value ?? 0) > 0 };
}
