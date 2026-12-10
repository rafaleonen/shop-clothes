import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CreateBucketCommand, type S3Client } from "@aws-sdk/client-s3";
import {
  LocalstackContainer,
  type StartedLocalStackContainer,
} from "@testcontainers/localstack";
import { createS3Client } from "./s3-client";
import { S3Store } from "./s3-store";

// Mesma imagem do infra/compose.base.yml: a última Community, que sobe sem auth token.
const LOCALSTACK_IMAGE = "localstack/localstack:4.12";
const BUCKET = "test-bucket";
const PUBLIC_BASE_URL = "http://localhost:4566";

const stream = (text: string) => Readable.from([Buffer.from(text)]);

describe("S3Store", () => {
  let container: StartedLocalStackContainer;
  let client: S3Client;
  let store: S3Store;

  beforeAll(async () => {
    container = await new LocalstackContainer(LOCALSTACK_IMAGE)
      .withEnvironment({ SERVICES: "s3" })
      .start();
    client = createS3Client({
      region: "us-east-1",
      endpoint: container.getConnectionUri(),
      credentials: { accessKeyId: "test", secretAccessKey: "test" },
    });
    await client.send(new CreateBucketCommand({ Bucket: BUCKET }));
    store = new S3Store({ client, bucket: BUCKET, publicBaseUrl: PUBLIC_BASE_URL });
  }, 120_000);

  afterAll(async () => {
    client.destroy();
    await container.stop();
  });

  it("grava e lê de volta o arquivo pela key, com o content type", async () => {
    const stored = await store.upload({
      key: "products/img-1.webp",
      body: stream("imagem 1"),
      contentType: "image/webp",
    });

    expect(stored).toEqual({
      key: "products/img-1.webp",
      url: `${PUBLIC_BASE_URL}/${BUCKET}/products/img-1.webp`,
    });

    const file = await store.getByKey("products/img-1.webp");
    expect(file).not.toBeNull();
    expect(file?.contentType).toBe("image/webp");
    expect(new TextDecoder().decode(file?.body)).toBe("imagem 1");
  });

  it("devolve null para uma key inexistente", async () => {
    expect(await store.getByKey("products/nao-existe.webp")).toBeNull();
  });

  it("um novo upload na mesma key sobrescreve o anterior", async () => {
    await store.upload({ key: "products/img-2.webp", body: stream("v1"), contentType: "image/webp" });
    await store.upload({ key: "products/img-2.webp", body: stream("v2"), contentType: "image/png" });

    const file = await store.getByKey("products/img-2.webp");
    expect(new TextDecoder().decode(file?.body)).toBe("v2");
    expect(file?.contentType).toBe("image/png");
  });

  it("codifica os segmentos da key na URL, mantendo as barras", async () => {
    const stored = await store.upload({
      key: "products/camiseta básica.webp",
      body: stream("x"),
      contentType: "image/webp",
    });

    expect(stored.url).toBe(`${PUBLIC_BASE_URL}/${BUCKET}/products/camiseta%20b%C3%A1sica.webp`);
    expect(await store.getByKey("products/camiseta básica.webp")).not.toBeNull();
  });

  it("envia um stream maior que uma parte (multipart upload) e lê de volta inteiro", async () => {
    const PART = 5 * 1024 * 1024;
    const chunks = [Buffer.alloc(PART, "a"), Buffer.alloc(PART, "b"), Buffer.alloc(1024, "c")];

    await store.upload({
      key: "products/grande.bin",
      body: Readable.from(chunks),
      contentType: "application/octet-stream",
    });

    const file = await store.getByKey("products/grande.bin");
    expect(file?.body.byteLength).toBe(2 * PART + 1024);
    expect(Buffer.from(file?.body ?? []).equals(Buffer.concat(chunks))).toBe(true);
  });

  it("erro no stream cancela o upload: nada fica gravado na key", async () => {
    const failing = new Readable({
      read() {
        this.destroy(new Error("cliente desconectou"));
      },
    });

    await expect(
      store.upload({ key: "products/falhou.webp", body: failing, contentType: "image/webp" }),
    ).rejects.toThrow();
    expect(await store.getByKey("products/falhou.webp")).toBeNull();
  });

  it("lança erro de infraestrutura (bucket inexistente), sem virar null", async () => {
    const other = new S3Store({ client, bucket: "nao-existe", publicBaseUrl: PUBLIC_BASE_URL });
    await expect(other.getByKey("products/img-1.webp")).rejects.toThrow();
  });
});
