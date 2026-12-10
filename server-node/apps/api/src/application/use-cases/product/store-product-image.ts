import { PassThrough, Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  EmptyImageError,
  ImageTooLargeError,
  UnsupportedImageTypeError,
} from "@/application/errors/product-image.errors";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { Store, StoredFile } from "@/application/ports/store";
import { left, right, type Either } from "@/core/either";

/** Formatos aceitos → extensão da key. O `Content-Type` gravado no S3 é o mesmo recebido. */
export const PRODUCT_IMAGE_TYPES = {
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
} as const satisfies Record<string, string>;

type ProductImageType = keyof typeof PRODUCT_IMAGE_TYPES;

export interface ProductImageFile {
  /** MIME type declarado pelo cliente (o `Content-Type` da parte do multipart). */
  contentType: string;
  /** O arquivo em stream, como chega da requisição: nunca é juntado em memória aqui. */
  file: Readable;
}

export interface StoreProductImageDeps {
  store: Store;
  idGenerator: IdGenerator;
  maxBytes: number;
}

export type StoreProductImageError = UnsupportedImageTypeError | ImageTooLargeError | EmptyImageError;

/**
 * Valida e sobe uma imagem de produto para o storage, em stream. Não é caso de uso: é a parte
 * comum do `UploadProductImage` (já liga ao produto) e do `UploadImage` (antes do cadastro).
 *
 * **Stream de ponta a ponta.** `pipeline(arquivo → limite de tamanho → PassThrough)`, e o
 * `PassThrough` é o corpo entregue ao `Store.upload`, que o consome enquanto os bytes ainda estão
 * chegando. O limite conta os bytes no caminho; passou de `maxBytes`, o pipeline falha, o
 * `PassThrough` é destruído com o erro e o upload é cancelado (nada fica gravado).
 *
 * Cada chamada gera uma key nova (`products/<id>.<ext>`): uma URL nunca muda de conteúdo, então
 * um cache (CDN, navegador) nunca serve a imagem velha.
 *
 * O tipo é conferido pelo `Content-Type` declarado, não pelo conteúdo (magic bytes). Falha do
 * storage ou do stream de entrada (cliente desconectou) é lançada.
 */
export async function storeProductImage(
  { store, idGenerator, maxBytes }: StoreProductImageDeps,
  { contentType, file }: ProductImageFile,
): Promise<Either<StoreProductImageError, StoredFile>> {
  if (!isProductImageType(contentType)) {
    return rejectProductImage(
      file,
      new UnsupportedImageTypeError(contentType, Object.keys(PRODUCT_IMAGE_TYPES)),
    );
  }

  const key = `products/${idGenerator.generate()}.${PRODUCT_IMAGE_TYPES[contentType]}`;
  const limit = new ByteLimit(maxBytes);
  const body = new PassThrough();

  // O pipeline e o upload andam juntos: o PassThrough só repassa o que o storage já pediu
  // (backpressure). allSettled porque, quando o limite estoura, os dois falham, e o que
  // interessa é o motivo do pipeline.
  const [piped, uploaded] = await Promise.allSettled([
    pipeline(file, limit, body),
    store.upload({ key, body, contentType }),
  ]);

  if (piped.status === "rejected" && piped.reason instanceof ImageTooLargeError) {
    return left(piped.reason);
  }
  if (piped.status === "rejected") throw piped.reason; // cliente desconectou, stream quebrou
  if (uploaded.status === "rejected") throw uploaded.reason; // storage fora do ar, credencial
  // Vazio só se descobre no fim do stream: o objeto vazio já subiu, mas ninguém recebe a URL.
  if (limit.total === 0) return left(new EmptyImageError());

  return right(uploaded.value);
}

/**
 * Recusa sem ler o arquivo, mas esvazia o stream: um multipart não consumido deixa a
 * requisição pendurada (o corpo nunca termina de ser lido).
 */
export function rejectProductImage<E>(file: Readable, error: E): Either<E, never> {
  file.resume();
  return left(error);
}

function isProductImageType(contentType: string): contentType is ProductImageType {
  return Object.hasOwn(PRODUCT_IMAGE_TYPES, contentType);
}

/** Repassa os bytes contando; passou do máximo, falha com `ImageTooLargeError`. */
class ByteLimit extends Transform {
  total = 0;

  constructor(private readonly maxBytes: number) {
    super();
  }

  override _transform(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null, data?: Buffer) => void,
  ): void {
    this.total += chunk.length;
    if (this.total > this.maxBytes) {
      callback(new ImageTooLargeError(this.maxBytes));
      return;
    }
    callback(null, chunk);
  }
}
