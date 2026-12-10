import { DomainError } from "@/core/error";

/** Formato de imagem fora da lista aceita (pelo `Content-Type` do arquivo enviado). */
export class UnsupportedImageTypeError extends DomainError {
  readonly code = "unsupported_image_type";
  readonly kind = "validation" as const; // 422
  constructor(
    readonly contentType: string,
    readonly accepted: readonly string[],
  ) {
    super(`Tipo de imagem "${contentType}" não aceito. Use: ${accepted.join(", ")}`);
  }
}

/** A imagem passou do tamanho máximo. Nada foi gravado: o upload foi cancelado no meio. */
export class ImageTooLargeError extends DomainError {
  readonly code = "image_too_large";
  readonly kind = "validation" as const; // 422
  constructor(readonly maxBytes: number) {
    super(`A imagem passou do limite de ${maxBytes} bytes`);
  }
}

/** Arquivo sem nenhum byte. */
export class EmptyImageError extends DomainError {
  readonly code = "empty_image";
  readonly kind = "validation" as const; // 422
  constructor() {
    super("A imagem está vazia");
  }
}
