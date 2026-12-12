import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import {
  EmptyImageError,
  ImageTooLargeError,
  UnsupportedImageTypeError,
} from "@/application/errors/product-image.errors";
import { InMemoryStore } from "@test/fakes/in-memory-store";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { expectLeft, expectRight } from "@test/helpers/either";
import { UploadImage } from "./upload-image.use-case";

const MAX_BYTES = 10;

/** Stream em pedaços, como chega do multipart. */
const fileOf = (...chunks: string[]) => Readable.from(chunks.map((c) => Buffer.from(c)));

describe("UploadImage", () => {
  let store: InMemoryStore;
  let sut: UploadImage;

  beforeEach(() => {
    store = new InMemoryStore();
    sut = new UploadImage(store, new SequentialIdGenerator(), MAX_BYTES);
  });

  it.each([
    ["image/webp", "webp"],
    ["image/png", "png"],
    ["image/jpeg", "jpg"],
  ])("%s: sobe em products/<id>.%s e devolve key e url", async (type, ext) => {
    const stored = expectRight(await sut.execute({ contentType: type, file: fileOf("abc", "def") }));

    const key = `products/id-1.${ext}`;
    expect(stored).toEqual({ key, url: `${InMemoryStore.BASE_URL}/${key}` });
    expect(store.files.get(key)).toEqual({ key, body: Buffer.from("abcdef"), contentType: type });
  });

  it("cada envio ganha uma key nova (mesmo arquivo)", async () => {
    const first = expectRight(await sut.execute({ contentType: "image/webp", file: fileOf("x") }));
    const second = expectRight(await sut.execute({ contentType: "image/webp", file: fileOf("x") }));

    expect(first.key).not.toBe(second.key);
    expect(store.files.size).toBe(2);
  });

  it("aceita exatamente o tamanho máximo", async () => {
    const stored = expectRight(
      await sut.execute({ contentType: "image/webp", file: fileOf("12345", "67890") }),
    );

    expect(store.files.get(stored.key)?.body.byteLength).toBe(MAX_BYTES);
  });

  it("um byte além do máximo → ImageTooLargeError, sem gravar nada", async () => {
    const error = expectLeft(
      await sut.execute({ contentType: "image/webp", file: fileOf("12345", "67890", "1") }),
    );

    expect(error).toBeInstanceOf(ImageTooLargeError);
    expect(error).toMatchObject({ maxBytes: MAX_BYTES });
    expect(store.files.size).toBe(0);
  });

  it("arquivo vazio → EmptyImageError", async () => {
    expect(expectLeft(await sut.execute({ contentType: "image/webp", file: fileOf() }))).toBeInstanceOf(
      EmptyImageError,
    );
  });

  it("tipo não aceito → UnsupportedImageTypeError, esvaziando o stream sem subir nada", async () => {
    const file = fileOf("GIF89a");
    const error = expectLeft(await sut.execute({ contentType: "image/gif", file }));

    expect(error).toBeInstanceOf(UnsupportedImageTypeError);
    await new Promise((resolve) => file.once("end", resolve));
    expect(store.files.size).toBe(0);
  });

  it("falha do storage é lançada", async () => {
    store.failWith = new Error("S3 fora do ar");

    await expect(sut.execute({ contentType: "image/webp", file: fileOf("abc") })).rejects.toThrow(
      "S3 fora do ar",
    );
  });
});
