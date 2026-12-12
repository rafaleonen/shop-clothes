import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";
import { left, right, type Either } from "@/core/either";

interface CardLast4Props {
  value: string;
}

/**
 * Os 4 últimos dígitos do cartão escolhido no checkout. Nunca o número inteiro.
 *
 * Só valida o formato. Quais finais existem (0001 aprovado, 0002 recusado...) é
 * regra do simulador de pagamento, não do pedido: um final desconhecido é recusado
 * pelo payment, como num gateway de verdade.
 */
export class CardLast4 extends ValueObject<CardLast4Props> {
  private constructor(props: CardLast4Props) {
    super(props);
  }

  static of(raw: string): Either<InvalidValueError, CardLast4> {
    const value = raw.trim();
    if (!/^\d{4}$/.test(value)) {
      return left(
        new InvalidValueError("CardLast4", "use exatamente 4 dígitos"),
      );
    }
    return right(new CardLast4({ value }));
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: string): CardLast4 {
    return new CardLast4({ value });
  }

  get value(): string {
    return this.props.value;
  }

  /** "•••• 0001": para exibir sem parecer um número de cartão inteiro. */
  get masked(): string {
    return `•••• ${this.props.value}`;
  }
}
