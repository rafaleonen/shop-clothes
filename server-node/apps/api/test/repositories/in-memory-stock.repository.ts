import { left, right, type Either } from "@/core/either";
import {
  StockItem,
  type StockMovement,
} from "@/domain/entities/stock-item.entity";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import {
  StockMovementAlreadyRecordedError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type {
  StockRepository,
  StockUpdateError,
} from "@/domain/repositories/stock.repository";
import type { Rollbackable } from "@test/fakes/in-memory-unit-of-work";
import type { InMemoryProductRepository } from "./in-memory-product.repository";

/**
 * StockRepository em memória, com o mesmo comportamento do Drizzle:
 * - guarda e devolve **cópias** (sem movimentos pendentes, como vindo do banco):
 *   alterar a entidade sem chamar update não muda o "banco";
 * - lock otimista: update só grava se a version gravada for `stock.version`, e incrementa;
 *   senão → StockVersionConflictError;
 * - movimentos com a unique (pedido, produto, tipo) → StockMovementAlreadyRecordedError, sem
 *   alterar nada (ADJUST não tem pedido e nunca conflita, como NULL numa UNIQUE do Postgres);
 * - FK do produto (stock_product_id_fkey) → ProductNotFoundError, **só se** receber o
 *   repositório de produtos;
 * - findByProducts sem ordem garantida (ordem de inserção);
 * - findBy...ForUpdate não trava nada (não há concorrência em memória): devolve como o Postgres
 *   (ordem de productId) e registra em `locks` o que foi pedido, para o teste conferir que o
 *   caso de uso travou o saldo antes de alterar. A fila de verdade é testada no Postgres;
 * - `Rollbackable`: um rollback da InMemoryUnitOfWork desfaz saldos e movimentos do `run`.
 */
export class InMemoryStockRepository implements StockRepository, Rollbackable {
  private rows = new Map<string, StockItem>();
  private readonly recorded: StockMovement[] = [];

  constructor(
    stockItems: StockItem[] = [],
    private readonly products?: InMemoryProductRepository,
  ) {
    for (const s of stockItems) this.rows.set(s.productId, clone(s));
  }

  /** Cópias de todos os saldos gravados, para asserções. */
  get items(): StockItem[] {
    return [...this.rows.values()].map((s) => clone(s));
  }

  /** Produtos pedidos com lock (findBy...ForUpdate), na ordem dos pedidos. */
  readonly locks: string[] = [];

  /** Movimentos gravados (append-only), na ordem de gravação. */
  get movements(): StockMovement[] {
    return [...this.recorded];
  }

  snapshot(): () => void {
    const saved = new Map(this.rows);
    const recordedCount = this.recorded.length;
    return () => {
      this.rows = saved;
      this.recorded.length = recordedCount; // append-only: basta cortar o que entrou depois
    };
  }

  findByProduct(productId: string): Promise<StockItem | null> {
    const row = this.rows.get(productId);
    return Promise.resolve(row ? clone(row) : null);
  }

  findByProducts(productIds: string[]): Promise<StockItem[]> {
    const wanted = new Set(productIds);
    return Promise.resolve(
      [...this.rows.values()]
        .filter((s) => wanted.has(s.productId))
        .map((s) => clone(s)),
    );
  }

  findByProductForUpdate(productId: string): Promise<StockItem | null> {
    this.locks.push(productId);
    return this.findByProduct(productId);
  }

  async findByProductsForUpdate(productIds: string[]): Promise<StockItem[]> {
    const unique = [...new Set(productIds)].sort();
    this.locks.push(...unique);
    const found = await this.findByProducts(unique);
    return found.sort((a, b) => a.productId.localeCompare(b.productId));
  }

  async create(
    stockItem: StockItem,
  ): Promise<Either<ProductNotFoundError, void>> {
    if (this.rows.has(stockItem.productId)) {
      throw new Error(
        `Estoque de ${stockItem.productId} já existe (PK duplicada)`,
      );
    }
    const movements = stockItem.pullMovements();

    if (
      this.products &&
      !(await this.products.findById(stockItem.productId))
    ) {
      return left(new ProductNotFoundError(stockItem.productId));
    }

    this.rows.set(stockItem.productId, clone(stockItem));
    this.recorded.push(...movements);
    return right(undefined);
  }

  update(stockItem: StockItem): Promise<Either<StockUpdateError, void>> {
    const movements = stockItem.pullMovements();
    const current = this.rows.get(stockItem.productId);

    // Como o UPDATE ... WHERE product_id = ? AND version = ?: sem a linha ou com outra version, nada muda.
    if (current?.version !== stockItem.version) {
      return Promise.resolve(
        left(
          new StockVersionConflictError(stockItem.productId, stockItem.version),
        ),
      );
    }

    // Confere antes de alterar: no banco, a violação desfaz também o UPDATE do saldo.
    if (movements.some((m) => this.isRecorded(m))) {
      return Promise.resolve(
        left(new StockMovementAlreadyRecordedError(stockItem.productId)),
      );
    }

    this.rows.set(
      stockItem.productId,
      clone(stockItem, current.version + 1),
    );
    this.recorded.push(...movements);
    return Promise.resolve(right(undefined));
  }

  private isRecorded(movement: StockMovement): boolean {
    if (movement.orderId === null) return false;
    return this.recorded.some(
      (r) =>
        r.orderId === movement.orderId &&
        r.productId === movement.productId &&
        r.type === movement.type,
    );
  }
}

function clone(stockItem: StockItem, version = stockItem.version): StockItem {
  return StockItem.restore(stockItem.productId, {
    productId: stockItem.productId,
    onHand: stockItem.onHand, // StockLevel é imutável: pode ser compartilhado
    reserved: stockItem.reserved,
    version,
  });
}
