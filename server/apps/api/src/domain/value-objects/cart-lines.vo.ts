import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import type { InvalidValueError } from "../errors/shared.errors";
import {
  CartLineNotFoundError,
  DuplicateCartLineError,
} from "../errors/cart.errors";
import { CartLine } from "./cart-line.vo";
import type { Quantity } from "./quantity.vo";

interface CartLinesProps {
  lines: readonly CartLine[];
}

/**
 * As linhas do carrinho como conjunto: pode ser vazio, mas nunca tem produto repetido
 * (adicionar um produto que já está soma as quantidades).
 * Imutável: toda operação devolve um novo CartLines.
 */
export class CartLines extends ValueObject<CartLinesProps> {
  private constructor(lines: readonly CartLine[]) {
    super({ lines });
  }

  static empty(): CartLines {
    return new CartLines([]);
  }

  static of(
    lines: readonly CartLine[],
  ): Either<DuplicateCartLineError, CartLines> {
    const seen = new Set<string>();
    for (const line of lines) {
      if (seen.has(line.productId)) {
        return left(new DuplicateCartLineError(line.productId));
      }
      seen.add(line.productId);
    }
    return right(new CartLines([...lines]));
  }

  /** Reconstrói a partir do Redis, sem validar. */
  static restore(lines: readonly CartLine[]): CartLines {
    return new CartLines([...lines]);
  }

  get lines(): readonly CartLine[] {
    return this.props.lines;
  }

  get isEmpty(): boolean {
    return this.props.lines.length === 0;
  }

  /** Soma das quantidades (ex.: badge "5 itens" no ícone do carrinho). */
  get totalQuantity(): number {
    return this.props.lines.reduce((sum, l) => sum + l.quantity.value, 0);
  }

  find(productId: string): CartLine | undefined {
    return this.props.lines.find((l) => l.productId === productId);
  }

  /** Adiciona o produto ou soma à quantidade existente. Falha se passar de Quantity.MAX. */
  add(
    productId: string,
    quantity: Quantity,
  ): Either<InvalidValueError, CartLines> {
    const existing = this.find(productId);
    if (!existing) {
      return right(
        new CartLines([
          ...this.props.lines,
          CartLine.create(productId, quantity),
        ]),
      );
    }

    const merged = existing.quantity.add(quantity);
    if (merged.isLeft()) return left(merged.value);
    return right(this.replace(existing.withQuantity(merged.value)));
  }

  /** Troca a quantidade de um produto que já está no carrinho. */
  setQuantity(
    productId: string,
    quantity: Quantity,
  ): Either<CartLineNotFoundError, CartLines> {
    const existing = this.find(productId);
    if (!existing) return left(new CartLineNotFoundError(productId));
    return right(this.replace(existing.withQuantity(quantity)));
  }

  /** Idempotente: remover um produto que não está no carrinho não é erro. */
  remove(productId: string): CartLines {
    return new CartLines(
      this.props.lines.filter((l) => l.productId !== productId),
    );
  }

  private replace(line: CartLine): CartLines {
    return new CartLines(
      this.props.lines.map((l) => (l.productId === line.productId ? line : l)),
    );
  }
}
