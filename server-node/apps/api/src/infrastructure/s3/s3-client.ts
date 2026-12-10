import { S3Client } from "@aws-sdk/client-s3";

export interface S3ClientOptions {
  region: string;
  /**
   * Endpoint de um S3 compatível (no dev, o LocalStack: http://localhost:4566).
   * Sem endpoint, o SDK usa o S3 da AWS na `region`.
   */
  endpoint?: string;
  /**
   * Credenciais explícitas. Sem elas, o SDK usa a cadeia padrão (AWS_ACCESS_KEY_ID /
   * AWS_SECRET_ACCESS_KEY, perfil, role). O LocalStack aceita qualquer par (ex.: test/test).
   */
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

/**
 * Cria o cliente do S3. Um por processo (quem chama é o composition root ou o teste);
 * `client.destroy()` no shutdown fecha as conexões HTTP.
 *
 * Com `endpoint`, usa path-style (`http://host/bucket/key`): o LocalStack não resolve o
 * virtual-hosted (`http://bucket.host/key`) sem DNS extra.
 */
export function createS3Client(options: S3ClientOptions): S3Client {
  // exactOptionalPropertyTypes: campo ausente não pode ir como `undefined` explícito.
  return new S3Client({
    region: options.region,
    ...(options.endpoint !== undefined && { endpoint: options.endpoint, forcePathStyle: true }),
    ...(options.credentials !== undefined && { credentials: options.credentials }),
  });
}
