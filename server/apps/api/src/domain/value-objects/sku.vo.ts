import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";
import { left, right, type Either } from "@/core/either";

interface SkuProps {
  value: string;
}

export class Sku extends ValueObject<SkuProps> {
  private constructor(props: SkuProps) {
    super(props);
  }

  static of(raw: string): Either<InvalidValueError, Sku> {
    const value = raw.trim().toUpperCase(); // normaliza na entrada: "cam-001 " == "CAM-001"
    if (!/^[A-Z0-9-]{3,32}$/.test(value)) {
      return left(
        new InvalidValueError(
          "Sku",
          "use 3 a 32 caracteres: letras, números e hífen",
        ),
      );
    }
    return right(new Sku({ value }));
  }

  /** Reconstrói a partir do banco, sem validar nem normalizar. */
  static restore(value: string): Sku {
    return new Sku({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
