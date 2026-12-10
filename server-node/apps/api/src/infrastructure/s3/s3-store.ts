import { GetObjectCommand, NoSuchKey, type S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import type { Store, StoredFile, StoreFile, UploadFile } from "@/application/ports/store";

export interface S3StoreOptions {
  client: S3Client;
  bucket: string;
  /**
   * Base pública das URLs devolvidas no upload, sem barra no fim. A URL fica
   * `<publicBaseUrl>/<bucket>/<key>` (path-style). No dev: http://localhost:4566 (o LocalStack
   * visto do navegador, não o `localstack:4566` da rede do compose).
   */
  publicBaseUrl: string;
}

/** Sem Content-Type gravado no objeto: o padrão do S3. */
const DEFAULT_CONTENT_TYPE = "application/octet-stream";

/**
 * Adaptador S3 da porta `Store` (AWS SDK v3; no dev, o LocalStack do compose).
 *
 * - `upload` usa o `Upload` do lib-storage: aceita stream de tamanho desconhecido (o PutObject
 *   exige o tamanho antes) e envia em partes de 5 MB (multipart upload) conforme os bytes chegam.
 *   Só uma parte por vez fica em memória (`queueSize: 1`), nunca o arquivo inteiro; arquivo
 *   menor que uma parte vai num PutObject só. A mesma key sobrescreve, então repetir é seguro.
 *   Erro no stream ou no S3 aborta o upload (e o multipart, sem deixar partes órfãs).
 * - `getByKey` lê o objeto inteiro para a memória (imagens de produto são pequenas);
 *   key inexistente → `null`.
 * - Os outros erros do SDK (bucket inexistente, credencial, rede) são lançados.
 */
export class S3Store implements Store {
  constructor(private readonly options: S3StoreOptions) {}

  async upload(file: UploadFile): Promise<StoredFile> {
    const upload = new Upload({
      client: this.options.client,
      params: {
        Bucket: this.options.bucket,
        Key: file.key,
        Body: file.body,
        ContentType: file.contentType,
      },
      queueSize: 1,
    });
    await upload.done();
    return { key: file.key, url: this.publicUrl(file.key) };
  }

  async getByKey(key: string): Promise<StoreFile | null> {
    try {
      const response = await this.options.client.send(
        new GetObjectCommand({ Bucket: this.options.bucket, Key: key }),
      );
      if (response.Body === undefined) {
        throw new Error(`S3 GetObject ${key}: resposta sem corpo`);
      }
      // Lê o stream inteiro: também libera o socket (stream não consumido prende a conexão).
      const body = await response.Body.transformToByteArray();
      return { key, body, contentType: response.ContentType ?? DEFAULT_CONTENT_TYPE };
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  /** Cada segmento da key é codificado; as barras continuam separando "pastas". */
  private publicUrl(key: string): string {
    const path = key.split("/").map(encodeURIComponent).join("/");
    return `${this.options.publicBaseUrl}/${this.options.bucket}/${path}`;
  }
}
