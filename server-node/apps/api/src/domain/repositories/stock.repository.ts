import type { Either } from "@/core/either";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import type { ProductNotFoundError } from "@/domain/errors/product.errors";
import type {
  StockMovementAlreadyRecordedError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";

/** O que pode dar errado ao gravar o saldo por causa de outra escrita concorrente. */
export type StockUpdateError =
  | StockVersionConflictError
  | StockMovementAlreadyRecordedError;

/**
 * Estratégia de concorrência: lock otimista pela coluna `version` (como em Order).
 * `create` e `update` gravam o saldo e os `pullMovements()` juntos, numa transação
 * (savepoint, se já estiverem dentro de uma UnitOfWork).
 *
 * Depois de um `left`, a instância já perdeu os movimentos pendentes: descarte e recarregue.
 */
export interface StockRepository {
  findByProduct(productId: string): Promise<StockItem | null>;
  /**
   * Os saldos dos produtos (ex.: todos os itens de um pedido, para o StockAllocationService).
   * Sem ordem garantida (como um `WHERE product_id IN (...)`); produtos sem estoque são ignorados.
   */
  findByProducts(productIds: string[]): Promise<StockItem[]>;
  /**
   * Insere o saldo inicial de um produto e grava os pullMovements().
   * - produto inexistente (FK `stock_product_id_fkey`) → ProductNotFoundError.
   * Produto que já tem estoque (PK duplicada) lança: o caso de uso confere com findByProduct.
   */
  create(stock: StockItem): Promise<Either<ProductNotFoundError, void>>;
  /**
   * Atualiza o saldo e grava os pullMovements(), tudo ou nada.
   * - version no banco diferente de `stock.version` → StockVersionConflictError;
   * - movimento (pedido, produto, tipo) já gravado → StockMovementAlreadyRecordedError
   *   (o saldo também não muda: é o que torna a compensação idempotente).
   * Depois de um update bem-sucedido a instância fica com a version antiga: para alterar de
   * novo, recarregue.
   */
  update(stock: StockItem): Promise<Either<StockUpdateError, void>>;
}
