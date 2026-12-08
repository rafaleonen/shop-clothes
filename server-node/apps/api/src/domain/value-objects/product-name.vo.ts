import type { Either } from "@/core/either";
import type { InvalidValueError } from "../errors/shared.errors";
import { NonEmptyText } from "./non-empty-text.vo";

export class ProductName extends NonEmptyText {
  private constructor(value: string) {
    super(value);
  }

  static of(raw: string): Either<InvalidValueError, ProductName> {
    return NonEmptyText.parse("ProductName", raw, (v) => new ProductName(v));
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: string): ProductName {
    return new ProductName(value);
  }
}
