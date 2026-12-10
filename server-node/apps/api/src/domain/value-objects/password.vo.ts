import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";

interface PasswordProps {
  value: string;
}

/**
 * Senha em texto puro, validada, a caminho do Hasher. Nunca é gravada (o banco guarda só o
 * hash) e por isso não tem `restore`.
 *
 * - Mínimo de 8 caracteres. O OWASP recomenda 15 sem segundo fator; 8 basta para estudo e
 *   aceita a senha do seed (`senha123`).
 * - Máximo de 128: o argon2 processa a senha inteira, e uma senha de megabytes vira DoS.
 * - Sem trim: espaços nas pontas fazem parte da senha.
 * - `toString`/`toJSON` não expõem o valor: um log descuidado não vaza a senha.
 */
export class Password extends ValueObject<PasswordProps> {
  static readonly MIN_LENGTH = 8;
  static readonly MAX_LENGTH = 128;

  private constructor(props: PasswordProps) {
    super(props);
  }

  static of(raw: string): Either<InvalidValueError, Password> {
    if (raw.length < Password.MIN_LENGTH) {
      return left(
        new InvalidValueError("Password", `use pelo menos ${Password.MIN_LENGTH} caracteres`),
      );
    }
    if (raw.length > Password.MAX_LENGTH) {
      return left(
        new InvalidValueError("Password", `use no máximo ${Password.MAX_LENGTH} caracteres`),
      );
    }
    return right(new Password({ value: raw }));
  }

  /** O texto puro, só para o Hasher. */
  get value(): string {
    return this.props.value;
  }

  toString(): string {
    return "[REDACTED]";
  }

  toJSON(): string {
    return "[REDACTED]";
  }
}
