import { AggregateRoot } from "@/core/aggregate-root";
import { left, right, type Either } from "@/core/either";
import { CartLines } from "@/domain/value-objects/cart-lines.vo";
import type { CartLine } from "@/domain/value-objects/cart-line.vo";
import type { Quantity } from "@/domain/value-objects/quantity.vo";
import type { InvalidValueError } from "@/domain/errors/shared.errors";
import type { CartLineNotFoundError } from "@/domain/errors/cart.errors";

export interface CartProps {
  lines: CartLines;
}

/**
 * Um carrinho por usuário: o id do carrinho é o userId (chave `cart:{userId}` no Redis).
 * No checkout, as linhas viram OrderItems com o preço copiado do produto.
 */
export class Cart extends AggregateRoot<CartProps> {
  private constructor(userId: string, props: CartProps) {
    super(userId, props);
  }

  /** Carrinho novo, vazio. */
  static create(userId: string): Cart {
    return new Cart(userId, { lines: CartLines.empty() });
  }

  /** Reconstrói a partir do Redis, sem validar. */
  static restore(userId: string, props: CartProps): Cart {
    return new Cart(userId, props);
  }

  get userId(): string {
    return this.id;
  }

  get lines(): readonly CartLine[] {
    return this.props.lines.lines;
  }

  get isEmpty(): boolean {
    return this.props.lines.isEmpty;
  }

  get totalQuantity(): number {
    return this.props.lines.totalQuantity;
  }

  /** Adiciona o produto ou soma à quantidade que já está no carrinho. */
  addItem(
    productId: string,
    quantity: Quantity,
  ): Either<InvalidValueError, void> {
    const next = this.props.lines.add(productId, quantity);
    if (next.isLeft()) return left(next.value);

    this.props.lines = next.value;
    return right(undefined);
  }

  /** Troca a quantidade de um produto que já está no carrinho. */
  changeQuantity(
    productId: string,
    quantity: Quantity,
  ): Either<CartLineNotFoundError, void> {
    const next = this.props.lines.setQuantity(productId, quantity);
    if (next.isLeft()) return left(next.value);

    this.props.lines = next.value;
    return right(undefined);
  }

  /** Idempotente: remover um produto que não está no carrinho não é erro. */
  removeItem(productId: string): void {
    this.props.lines = this.props.lines.remove(productId);
  }

  /** Esvazia o carrinho (ex.: depois do checkout). */
  clear(): void {
    this.props.lines = CartLines.empty();
  }
}
