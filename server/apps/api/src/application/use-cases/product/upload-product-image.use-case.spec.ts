import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import {
  EmptyImageError,
  ImageTooLargeError,
  UnsupportedImageTypeError,
} from "@/application/errors/product-image.errors";
import { ProductNotFoundError } from "@/domain/errors/product.errors";
import { makeProduct } from "@test/factories/make-product";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryStore } from "@test/fakes/in-memory-store";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { expectLeft, expectRight } from "@test/helpers/either";
import { imageUrl } from "@test/helpers/value-objects";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { UploadProductImage } from "./upload-product-image.use-case";

const CREATED = new Date("2026-01-01T10:00:00Z"); // o de makeProduct
const NOW = new Date("2026-03-01T12:00:00Z");
const MAX_BYTES = 10;

/** Stream em pedaços, como chega do multipart. */
const fileOf = (...chunks: string[]) => Readable.from(chunks.map((c) => Buffer.from(c)));

describe("UploadProductImage", () => {
  let products: InMemoryProductRepository;
  let store: InMemoryStore;
  let sut: UploadProductImage;

  const stored = () => products.findById("product-1");

  beforeEach(() => {
    products = new InMemoryProductRepository([makeProduct()]);
    store = new InMemoryStore();
    sut = new UploadProductImage(
      products,
      store,
      new SequentialIdGenerator(),
      new FixedClock(NOW),
      MAX_BYTES,
    );
  });

  it.each([
    ["image/webp", "webp"],
    ["image/png", "png"],
    ["image/jpeg", "jpg"],
  ])("%s: sobe o arquivo em products/<id>.%s e grava a URL no produto", async (type, ext) => {
    const product = expectRight(
      await sut.execute({ productId: "product-1", contentType: type, file: fileOf("abc", "def") }),
    );

    const key = `products/id-1.${ext}`;
    expect(store.files.get(key)).toEqual({ key, body: Buffer.from("abcdef"), contentType: type });
    expect(product.imageUrl?.value).toBe(`${InMemoryStore.BASE_URL}/${key}`);

    const saved = await stored();
    expect(saved?.imageUrl?.value).toBe(`${InMemoryStore.BASE_URL}/${key}`);
    expect(saved?.updatedAt).toEqual(NOW);
  });

  it("troca a imagem anterior, numa key nova", async () => {
    products = new InMemoryProductRepository([
      makeProduct({ imageUrl: imageUrl(`${InMemoryStore.BASE_URL}/products/antiga.webp`) }),
    ]);
    sut = new UploadProductImage(products, store, new SequentialIdGenerator(), new FixedClock(NOW), MAX_BYTES);

    expectRight(await sut.execute({ productId: "product-1", contentType: "image/webp", file: fileOf("x") }));

    expect((await stored())?.imageUrl?.value).toBe(`${InMemoryStore.BASE_URL}/products/id-1.webp`);
  });

  it("aceita exatamente o tamanho máximo", async () => {
    expectRight(
      await sut.execute({
        productId: "product-1",
        contentType: "image/webp",
        file: fileOf("12345", "67890"),
      }),
    );

    expect(store.files.get("products/id-1.webp")?.body.byteLength).toBe(MAX_BYTES);
  });

  it("um byte além do máximo → ImageTooLargeError, sem gravar no storage nem no produto", async () => {
    const error = expectLeft(
      await sut.execute({
        productId: "product-1",
        contentType: "image/webp",
        file: fileOf("12345", "67890", "1"),
      }),
    );

    expect(error).toBeInstanceOf(ImageTooLargeError);
    expect(error).toMatchObject({ code: "image_too_large", maxBytes: MAX_BYTES });
    expect(store.files.size).toBe(0);
    expect((await stored())?.imageUrl).toBeNull();
    expect((await stored())?.updatedAt).toEqual(CREATED);
  });

  it("arquivo vazio → EmptyImageError, sem mexer no produto", async () => {
    const error = expectLeft(
      await sut.execute({ productId: "product-1", contentType: "image/webp", file: fileOf() }),
    );

    expect(error).toBeInstanceOf(EmptyImageError);
    expect((await stored())?.imageUrl).toBeNull();
  });

  it.each(["image/gif", "application/pdf", "text/plain", ""])(
    "tipo %o → UnsupportedImageTypeError, sem ler o arquivo nem subir nada",
    async (type) => {
      const file = fileOf("abc");
      const error = expectLeft(await sut.execute({ productId: "product-1", contentType: type, file }));

      expect(error).toBeInstanceOf(UnsupportedImageTypeError);
      expect(error).toMatchObject({ code: "unsupported_image_type", contentType: type });
      expect(store.files.size).toBe(0);
    },
  );

  it("produto inexistente → ProductNotFoundError, sem subir nada", async () => {
    const error = expectLeft(
      await sut.execute({ productId: "missing", contentType: "image/webp", file: fileOf("abc") }),
    );

    expect(error).toBeInstanceOf(ProductNotFoundError);
    expect(store.files.size).toBe(0);
  });

  it("recusa sem ler, mas esvazia o stream (o corpo da requisição termina)", async () => {
    const file = fileOf("abc");
    expectLeft(await sut.execute({ productId: "missing", contentType: "image/webp", file }));

    await new Promise((resolve) => file.once("end", resolve));
    expect(file.readableEnded).toBe(true);
  });

  it("falha do storage é lançada e o produto não muda", async () => {
    store.failWith = new Error("S3 fora do ar");

    await expect(
      sut.execute({ productId: "product-1", contentType: "image/webp", file: fileOf("abc") }),
    ).rejects.toThrow("S3 fora do ar");
    expect((await stored())?.imageUrl).toBeNull();
  });

  it("erro no stream de entrada (cliente desconectou) é lançado e o produto não muda", async () => {
    const broken = new Readable({
      read() {
        this.destroy(new Error("conexão encerrada"));
      },
    });

    await expect(
      sut.execute({ productId: "product-1", contentType: "image/webp", file: broken }),
    ).rejects.toThrow("conexão encerrada");
    expect(store.files.size).toBe(0);
    expect((await stored())?.imageUrl).toBeNull();
  });
});
