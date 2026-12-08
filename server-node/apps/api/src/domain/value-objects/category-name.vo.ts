import type { Either } from "@/core/either";
import type { InvalidValueError } from "../errors/shared.errors";
import { NonEmptyText } from "./non-empty-text.vo";

export class CategoryName extends NonEmptyText {
  private constructor(value: string) {
    super(value);
  }

  static of(raw: string): Either<InvalidValueError, CategoryName> {
    return NonEmptyText.parse("CategoryName", raw, (v) => new CategoryName(v));
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: string): CategoryName {
    return new CategoryName(value);
  }
}
