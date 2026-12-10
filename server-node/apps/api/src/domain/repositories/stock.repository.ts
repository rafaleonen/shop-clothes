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
 * Estratégia de concorrência: **lock pessimista** para escrever. O saldo de um produto é a linha
 * mais disputada do sistema (todo checkout, toda liberação da saga, todo ajuste mexe nela); com
 * lock otimista, num produto concorrido a maioria das transações daria conflito e esgotaria as
 * tentativas. Quem vai alterar o saldo lê com `findByProduct(s)ForUpdate`, dentro de uma
 * UnitOfWork, e as transações fazem fila na linha.
 *
 * A coluna `version` continua no `update` como rede de segurança: com o lock ela nunca diverge,
 * então um StockVersionConflictError significa que alguém escreveu sem travar (bug).
 *
 * `create` e `update` gravam o saldo e os `pullMovements()` juntos, numa transação
 * (savepoint, se já estiverem dentro de uma UnitOfWork).
 *
 * Depois de um `left`, a instância já perdeu os movimentos pendentes: descarte e recarregue.
 */
export interface StockRepository {
  /** Leitura sem lock (consultas, telas). Para alterar o saldo, use findByProductForUpdate. */
  findByProduct(productId: string): Promise<StockItem | null>;
  /**
   * Lê e trava a linha (`SELECT ... FOR UPDATE`) até o fim da transação: outra transação que
   * queira travar ou alterar o mesmo saldo espera. **Só dentro de uma UnitOfWork**: fora dela o
   * lock acaba junto com a query e não protege nada.
   */
  findByProductForUpdate(productId: string): Promise<StockItem | null>;
  /**
   * Como findByProductForUpdate, para vários produtos (o checkout e a saga). As linhas são
   * travadas **em ordem de product_id**: dois checkouts com os mesmos produtos em ordens
   * diferentes travariam um esperando o outro (deadlock) se cada um travasse na sua ordem.
   * Devolve na ordem de product_id; produtos sem estoque são ignorados.
   */
  findByProductsForUpdate(productIds: string[]): Promise<StockItem[]>;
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
   * - version no banco diferente de `stock.version` → StockVersionConflictError (com o saldo lido
 *   por findBy...ForUpdate, só se alguém escreveu sem travar);
   * - movimento (pedido, produto, tipo) já gravado → StockMovementAlreadyRecordedError
   *   (o saldo também não muda: é o que torna a compensação idempotente).
   * Depois de um update bem-sucedido a instância fica com a version antiga: para alterar de
   * novo, recarregue.
   */
  update(stock: StockItem): Promise<Either<StockUpdateError, void>>;
}
