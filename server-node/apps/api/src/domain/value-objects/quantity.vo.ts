import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";
import { left, right, type Either } from "@/core/either";

interface QuantityProps {
  value: number;
}

export class Quantity extends ValueObject<QuantityProps> {
  private constructor(props: QuantityProps) {
    super(props);
  }

  /**
   * Limite de sanidade por operação (pedido, reserva, entrada de estoque).
   * Garante que preço × quantidade nunca estoura o inteiro seguro em Money.multiply.
   */
  static readonly MAX = 1_000_000;

  static of(value: number): Either<InvalidValueError, Quantity> {
    if (!Number.isInteger(value) || value <= 0 || value > Quantity.MAX) {
      return left(
        new InvalidValueError(
          "Quantity",
          `deve ser um inteiro entre 1 e ${Quantity.MAX}`,
        ),
      );
    }

    return right(new Quantity({ value }));
  }

  /** Reconstrói a partir do banco/Redis, sem validar. Só o mapper de persistência e os testes usam. */
  static restore(value: number): Quantity {
    return new Quantity({ value });
  }

  get value(): number {
    return this.props.value;
  }

  // Continua Either: somar duas quantidades vindas do usuário pode passar de MAX.
  add(other: Quantity): Either<InvalidValueError, Quantity> {
    return Quantity.of(this.value + other.value);
  }
}
