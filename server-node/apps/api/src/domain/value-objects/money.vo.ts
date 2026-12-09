import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";
import { left, right, type Either } from "@/core/either";
import type { Quantity } from "./quantity.vo";

interface MoneyProps {
  cents: number;
}

// Dinheiro SEMPRE em centavos inteiros (BRL). Nunca float: 0.1 + 0.2 !== 0.3.
export class Money extends ValueObject<MoneyProps> {
  private constructor(props: MoneyProps) {
    super(props);
  }

  static fromCents(cents: number): Either<InvalidValueError, Money> {
    if (!Number.isSafeInteger(cents) || cents < 0) {
      return left(
        new InvalidValueError(
          "Money",
          "deve ser um inteiro não negativo de centavos",
        ),
      );
    }
    return right(new Money({ cents }));
  }

  /** Reconstrói a partir do banco, sem validar (a coluna já tem CHECK price_cents >= 0). */
  static restore(cents: number): Money {
    return new Money({ cents });
  }

  static zero(): Money {
    return new Money({ cents: 0 });
  }

  get cents(): number {
    return this.props.cents;
  }

  /** Só falha se a soma passar de ~R$ 90 trilhões: isso é bug, não regra, então lança. */
  add(other: Money): Money {
    return Money.unsafe(this.cents + other.cents);
  }

  // Continua Either: resultado negativo é regra de negócio (ex.: desconto maior que o preço).
  subtract(other: Money): Either<InvalidValueError, Money> {
    return Money.fromCents(this.cents - other.cents);
  }

  /**
   * Quantity já é inteira e limitada a Quantity.MAX, então só estoura com preço
   * acima de ~R$ 90 milhões por unidade: isso é bug, não regra, então lança.
   */
  multiply(quantity: Quantity): Money {
    return Money.unsafe(this.cents * quantity.value);
  }

  isGreaterThan(other: Money): boolean {
    return this.cents > other.cents;
  }

  format(): string {
    // só apresentação; a regra nunca usa isto
    return (this.cents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  private static unsafe(cents: number): Money {
    const result = Money.fromCents(cents);
    if (result.isLeft()) {
      throw new RangeError(`Money fora do intervalo: ${cents} centavos`);
    }
    return result.value;
  }
}
