import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";

interface NonEmptyTextProps {
  value: string;
}

/**
 * Base para textos obrigatórios (nomes, títulos...): sem espaços nas pontas e nunca vazio.
 *
 * Cada conceito ganha sua própria subclasse (ProductName, PersonName). Assim o erro
 * aponta o campo certo e o compilador não deixa trocar um pelo outro.
 */
export abstract class NonEmptyText extends ValueObject<NonEmptyTextProps> {
  protected constructor(value: string) {
    super({ value });
  }

  protected static parse<T extends NonEmptyText>(
    field: string,
    raw: string,
    build: (value: string) => T,
  ): Either<InvalidValueError, T> {
    const value = raw.trim();
    if (value === "") {
      return left(new InvalidValueError(field, "não pode ser vazio"));
    }
    return right(build(value));
  }

  get value(): string {
    return this.props.value;
  }

  toString(): string {
    return this.value;
  }
}
