import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";
import type { Quantity } from "./quantity.vo";

interface StockLevelProps {
  value: number;
}

/**
 * Saldo de estoque: inteiro >= 0. Diferente de Quantity (quantidade pedida, sempre > 0),
 * um saldo pode ser zero.
 *
 * plus/minus não retornam Either: quem chama confere a regra de negócio antes
 * (ex.: covers()). Se mesmo assim a conta sair do intervalo, é bug, então lança RangeError.
 */
export class StockLevel extends ValueObject<StockLevelProps> {
  private constructor(props: StockLevelProps) {
    super(props);
  }

  static of(value: number): Either<InvalidValueError, StockLevel> {
    if (!Number.isSafeInteger(value) || value < 0) {
      return left(
        new InvalidValueError("StockLevel", "deve ser um inteiro não negativo"),
      );
    }
    return right(new StockLevel({ value }));
  }

  static zero(): StockLevel {
    return new StockLevel({ value: 0 });
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: number): StockLevel {
    return new StockLevel({ value });
  }

  get value(): number {
    return this.props.value;
  }

  /** true se há saldo suficiente para atender `amount`. */
  covers(amount: Quantity | StockLevel): boolean {
    return this.value >= amount.value;
  }

  plus(amount: Quantity | StockLevel): StockLevel {
    return StockLevel.unsafe(this.value + amount.value);
  }

  /** Confira covers() antes: ficar negativo é bug, não regra de negócio. */
  minus(amount: Quantity | StockLevel): StockLevel {
    return StockLevel.unsafe(this.value - amount.value);
  }

  private static unsafe(value: number): StockLevel {
    const result = StockLevel.of(value);
    if (result.isLeft()) {
      throw new RangeError(`StockLevel fora do intervalo: ${value}`);
    }
    return result.value;
  }
}

