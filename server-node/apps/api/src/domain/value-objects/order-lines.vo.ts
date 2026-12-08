import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import type { OrderItem } from "../entities/order-item.entity";
import {
  DuplicateOrderItemError,
  EmptyOrderError,
} from "../errors/order.errors";
import { Money } from "./money.vo";

interface OrderLinesProps {
  items: readonly OrderItem[];
}

/**
 * Os itens de um pedido como conjunto: nunca vazio e sem produto repetido.
 * Quem tem um OrderLines em mãos não precisa validar de novo.
 */
export class OrderLines extends ValueObject<OrderLinesProps> {
  private constructor(items: readonly OrderItem[]) {
    super({ items });
  }

  static of(
    items: readonly OrderItem[],
  ): Either<EmptyOrderError | DuplicateOrderItemError, OrderLines> {
    if (items.length === 0) return left(new EmptyOrderError());

    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.productId)) {
        return left(new DuplicateOrderItemError(item.productId));
      }
      seen.add(item.productId);
    }

    return right(new OrderLines([...items])); // cópia: mudanças no array original não vazam
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(items: readonly OrderItem[]): OrderLines {
    return new OrderLines([...items]);
  }

  get items(): readonly OrderItem[] {
    return this.props.items;
  }

  /** Calculado: nunca diverge dos itens. */
  get total(): Money {
    return this.props.items.reduce(
      (sum, item) => sum.add(item.subtotal),
      Money.zero(),
    );
  }
}
