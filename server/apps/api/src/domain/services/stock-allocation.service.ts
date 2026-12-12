import { left, right, type Either } from "@/core/either";
import type { OrderItem } from "@/domain/entities/order-item.entity";
import type { Order } from "@/domain/entities/order.entity";
import type { StockItem } from "@/domain/entities/stock-item.entity";
import {
  InsufficientStockError,
  InvalidStockOperationError,
} from "@/domain/errors/stock.errors";

interface Allocation {
  item: OrderItem;
  stock: StockItem;
}

/**
 * Reserva, libera e confirma o estoque de um pedido inteiro, "tudo ou nada".
 *
 * StockItem.reserve só conhece um produto. Num pedido com N itens, reservar um a um
 * deixaria os primeiros alterados se o último falhasse. Aqui todos são checados
 * antes de qualquer alteração: numa falha, nenhum StockItem muda.
 *
 * Puro: o caso de uso carrega os StockItems dos produtos do pedido e passa aqui.
 */
export class StockAllocationService {
  /** Checkout: separa o estoque de todos os itens do pedido. */
  reserve(
    order: Order,
    stockItems: readonly StockItem[],
    now: Date,
  ): Either<InsufficientStockError, void> {
    const byProduct = StockAllocationService.index(stockItems);

    const allocations: Allocation[] = [];
    for (const item of order.items) {
      const stock = byProduct.get(item.productId);
      // Produto sem registro de estoque: para quem compra, é o mesmo que saldo zero.
      if (!stock) {
        return left(
          new InsufficientStockError(item.productId, item.quantity.value, 0),
        );
      }
      if (!stock.available.covers(item.quantity)) {
        return left(
          new InsufficientStockError(
            item.productId,
            item.quantity.value,
            stock.available.value,
          ),
        );
      }
      allocations.push({ item, stock });
    }

    for (const { item, stock } of allocations) {
      StockAllocationService.assertApplied(
        stock.reserve(order.id, item.quantity, now),
      );
    }
    return right(undefined);
  }

  /** Compensação da saga (pagamento recusado): devolve as reservas ao disponível. */
  release(
    order: Order,
    stockItems: readonly StockItem[],
    now: Date,
  ): Either<InvalidStockOperationError, void> {
    const allocations = StockAllocationService.reservedAllocations(
      order,
      stockItems,
      "liberar",
    );
    if (allocations.isLeft()) return left(allocations.value);

    for (const { item, stock } of allocations.value) {
      StockAllocationService.assertApplied(
        stock.release(order.id, item.quantity, now),
      );
    }
    return right(undefined);
  }

  /** Pedido pago: as reservas viram saída física do armazém. */
  commit(
    order: Order,
    stockItems: readonly StockItem[],
    now: Date,
  ): Either<InvalidStockOperationError, void> {
    const allocations = StockAllocationService.reservedAllocations(
      order,
      stockItems,
      "confirmar",
    );
    if (allocations.isLeft()) return left(allocations.value);

    for (const { item, stock } of allocations.value) {
      StockAllocationService.assertApplied(
        stock.commit(order.id, item.quantity, now),
      );
    }
    return right(undefined);
  }

  private static index(
    stockItems: readonly StockItem[],
  ): Map<string, StockItem> {
    return new Map(stockItems.map((s) => [s.productId, s]));
  }

  /** Confere que cada item do pedido tem estoque reservado suficiente para a ação. */
  private static reservedAllocations(
    order: Order,
    stockItems: readonly StockItem[],
    action: string,
  ): Either<InvalidStockOperationError, Allocation[]> {
    const byProduct = StockAllocationService.index(stockItems);

    const allocations: Allocation[] = [];
    for (const item of order.items) {
      const stock = byProduct.get(item.productId);
      if (!stock) {
        return left(
          new InvalidStockOperationError(
            `Não é possível ${action} o pedido ${order.id}: sem estoque para o produto ${item.productId}`,
          ),
        );
      }
      if (!stock.reserved.covers(item.quantity)) {
        return left(
          new InvalidStockOperationError(
            `Não é possível ${action} ${item.quantity.value} de ${item.productId}: há apenas ${stock.reserved.value} reservado(s)`,
          ),
        );
      }
      allocations.push({ item, stock });
    }
    return right(allocations);
  }

  // Tudo foi checado antes: um left aqui só acontece se este serviço e o StockItem divergirem (bug).
  private static assertApplied(result: Either<Error, void>): void {
    if (result.isLeft()) {
      throw new RangeError(
        `Operação de estoque falhou depois da checagem: ${result.value.message}`,
      );
    }
  }
}
