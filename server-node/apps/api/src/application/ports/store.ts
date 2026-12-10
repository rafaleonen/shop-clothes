import type { Readable } from "node:stream";

/**
 * Armazenamento de arquivos (imagens de produto) por `key`. Implementação real: S3
 * (`infrastructure/s3`; no dev, o LocalStack do compose).
 *
 * Não é domínio: o domínio guarda só a URL pública (`ImageUrl` no `Product`); quem sobe o
 * arquivo e grava a URL é o caso de uso.
 *
 * A `key` é o caminho do objeto no bucket (ex.: `products/<imageId>.webp`). Gravar de novo na
 * mesma key sobrescreve: com uma key determinística, repetir o upload é seguro.
 *
 * Falha de infraestrutura (bucket inexistente, storage fora do ar, credencial) é lançada, não
 * `left`: não é regra de negócio.
 */
export interface Store {
  /** Grava o arquivo na `key` (sobrescreve se já existir) e devolve onde ele ficou. */
  upload(file: UploadFile): Promise<StoredFile>;

  /** O arquivo da `key`, ou `null` se não existir. */
  getByKey(key: string): Promise<StoreFile | null>;
}

export interface UploadFile {
  readonly key: string;
  /**
   * Conteúdo em stream, de tamanho desconhecido: o adaptador envia conforme os bytes chegam,
   * sem juntar o arquivo inteiro em memória. Um erro no stream (ex.: arquivo grande demais)
   * cancela o upload, e nada fica gravado na key.
   */
  readonly body: Readable;
  /** MIME type (ex.: `image/webp`): volta no `Content-Type` de quem baixa o arquivo. */
  readonly contentType: string;
}

export interface StoredFile {
  readonly key: string;
  /** URL pública do arquivo: o que vai para `Product.imageUrl`. */
  readonly url: string;
}

export interface StoreFile {
  readonly key: string;
  readonly body: Uint8Array;
  readonly contentType: string;
}
