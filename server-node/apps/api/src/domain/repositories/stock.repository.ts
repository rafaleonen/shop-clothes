import type { StockItem } from "@/domain/entities/stock-item.entity";

export interface StockRepository {
  // A estratégia de concorrência (FOR UPDATE, version, UPDATE condicional) fica escondida aqui.
  findByProduct(productId: string): Promise<StockItem | null>;
  /** Insere o saldo inicial de um produto e grava os pullMovements(). */
  create(stock: StockItem): Promise<void>;
  /** Atualiza o saldo (respeitando a version) e grava os pullMovements(). */
  update(stock: StockItem): Promise<void>;
}
