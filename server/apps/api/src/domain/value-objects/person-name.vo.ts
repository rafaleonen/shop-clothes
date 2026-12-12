import type { Either } from "@/core/either";
import type { InvalidValueError } from "../errors/shared.errors";
import { NonEmptyText } from "./non-empty-text.vo";

export class PersonName extends NonEmptyText {
  private constructor(value: string) {
    super(value);
  }

  static of(raw: string): Either<InvalidValueError, PersonName> {
    return NonEmptyText.parse("PersonName", raw, (v) => new PersonName(v));
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: string): PersonName {
    return new PersonName(value);
  }
}
