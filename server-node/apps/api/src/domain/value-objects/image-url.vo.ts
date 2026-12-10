import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";

interface ImageUrlProps {
  value: string;
}

/**
 * URL pública da imagem de um produto (o objeto no storage, ex.: S3).
 * Só http(s) e no máximo 2048 caracteres, como o CHECK de `products.image_url`.
 */
export class ImageUrl extends ValueObject<ImageUrlProps> {
  static readonly MAX_LENGTH = 2048;

  private constructor(props: ImageUrlProps) {
    super(props);
  }

  static of(raw: string): Either<InvalidValueError, ImageUrl> {
    const value = raw.trim();
    if (value.length > ImageUrl.MAX_LENGTH) {
      return left(
        new InvalidValueError("ImageUrl", `use no máximo ${ImageUrl.MAX_LENGTH} caracteres`),
      );
    }
    const url = URL.parse(value);
    if (url === null || (url.protocol !== "http:" && url.protocol !== "https:")) {
      return left(new InvalidValueError("ImageUrl", "use uma URL http(s) válida"));
    }
    // Guarda o texto recebido (sem espaços), não url.href: a URL volta exatamente como veio.
    return right(new ImageUrl({ value }));
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: string): ImageUrl {
    return new ImageUrl({ value });
  }

  get value(): string {
    return this.props.value;
  }

  toString(): string {
    return this.value;
  }
}
