import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { left, right, type Either } from "@/core/either";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import {
  StockMovementAlreadyRecordedError,
  StockVersionConflictError,
} from "@/domain/errors/stock.errors";
import type {
  StockRepository,
  StockUpdateError,
} from "@/domain/repositories/stock.repository";
import type { DB } from "../client";
import { stock, stockMovements } from "../drizzle/schema";
import {
  getForeignKeyViolationConstraint,
  getUniqueViolationConstraint,
} from "../helpers/constraint-violation";
import { StockMapper } from "../mappers/stock.mapper";

/** Nomes das constraints em contracts/db/migrations (tabelas de estoque). */
const PRODUCT_FOREIGN_KEY = "stock_product_id_fkey";
const MOVEMENT_UNIQUE_CONSTRAINT = "stock_movements_order_product_type_key";

/** Sinal interno: desfaz o savepoint quando a version não bate. Nunca escapa do update. */
class VersionConflict extends Error {}

/**
 * Lock pessimista para escrever (`findBy...ForUpdate`, ver a porta), com a `version` conferida no
 * update como rede de segurança. Saldo e movimentos vão juntos em
 * `this.db.transaction`: transação própria fora da UnitOfWork, savepoint dentro dela.
 * Uma violação dentro do savepoint desfaz só o savepoint, mas o caso de uso deve devolver o
 * `left` mesmo assim, para a UnitOfWork desfazer o resto.
 */
export class DrizzleStockRepository implements StockRepository {
  constructor(private readonly db: DB) {}

  async findByProduct(productId: string): Promise<StockItem | null> {
    const [row] = await this.db
      .select()
      .from(stock)
      .where(eq(stock.productId, productId))
      .limit(1);

    return row ? StockMapper.toDomain(row) : null;
  }

  async findByProducts(productIds: string[]): Promise<StockItem[]> {
    if (productIds.length === 0) return []; // evita ir ao banco com um IN vazio

    const rows = await this.db
      .select()
      .from(stock)
      .where(inArray(stock.productId, [...new Set(productIds)]));

    return rows.map((row) => StockMapper.toDomain(row));
  }

  async findByProductForUpdate(productId: string): Promise<StockItem | null> {
    const [row] = await this.db
      .select()
      .from(stock)
      .where(eq(stock.productId, productId))
      .for("update");

    return row ? StockMapper.toDomain(row) : null;
  }

  async findByProductsForUpdate(productIds: string[]): Promise<StockItem[]> {
    if (productIds.length === 0) return [];

    // ORDER BY antes do FOR UPDATE: o Postgres trava as linhas na ordem em que as devolve, então
    // todas as transações travam na mesma ordem e não há espera circular (deadlock).
    const rows = await this.db
      .select()
      .from(stock)
      .where(inArray(stock.productId, [...new Set(productIds)]))
      .orderBy(asc(stock.productId))
      .for("update");

    return rows.map((row) => StockMapper.toDomain(row));
  }

  async create(
    stockItem: StockItem,
  ): Promise<Either<ProductNotFoundError, void>> {
    const movements = StockMapper.toPersistenceMovements(
      stockItem.pullMovements(),
    );

    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(stock).values(StockMapper.toPersistence(stockItem));
        if (movements.length > 0) {
          await tx.insert(stockMovements).values(movements);
        }
      });
      return right(undefined);
    } catch (error) {
      if (getForeignKeyViolationConstraint(error) === PRODUCT_FOREIGN_KEY) {
        return left(new ProductNotFoundError(stockItem.productId));
      }
      throw error; // PK duplicada (produto já tem estoque) é bug do caso de uso
    }
  }

  async update(
    stockItem: StockItem,
  ): Promise<Either<StockUpdateError, void>> {
    // productId fica no WHERE; version é incrementada pelo próprio banco.
    const {
      productId,
      version: _version,
      ...changes
    } = StockMapper.toPersistence(stockItem);
    const movements = StockMapper.toPersistenceMovements(
      stockItem.pullMovements(),
    );

    try {
      await this.db.transaction(async (tx) => {
        const updated = await tx
          .update(stock)
          .set({ ...changes, version: sql`${stock.version} + 1` })
          .where(
            and(
              eq(stock.productId, productId),
              eq(stock.version, stockItem.version),
            ),
          )
          .returning({ productId: stock.productId });
        if (updated.length === 0) throw new VersionConflict();

        // Movimento repetido (mesmo pedido, produto e tipo) lança aqui e desfaz o UPDATE acima.
        if (movements.length > 0) {
          await tx.insert(stockMovements).values(movements);
        }
      });
      return right(undefined);
    } catch (error) {
      if (error instanceof VersionConflict) {
        return left(
          new StockVersionConflictError(productId, stockItem.version),
        );
      }
      if (getUniqueViolationConstraint(error) === MOVEMENT_UNIQUE_CONSTRAINT) {
        return left(new StockMovementAlreadyRecordedError(productId));
      }
      throw error;
    }
  }
}
