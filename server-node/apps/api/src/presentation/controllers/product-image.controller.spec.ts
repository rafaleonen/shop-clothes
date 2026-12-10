import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import { UploadImage } from "@/application/use-cases/product/upload-image.use-case";
import { UploadProductImage } from "@/application/use-cases/product/upload-product-image.use-case";
import { makeProduct } from "@test/factories/make-product";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryStore } from "@test/fakes/in-memory-store";
import { ReplySpy } from "@test/fakes/reply-spy";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";
import { ProductImageController, type ImageFilePart } from "./product-image.controller";

const PRODUCT = "00000000-0000-4000-8000-000000000011";
const MISSING = "00000000-0000-4000-8000-0000000000ff";
const NOW = new Date("2026-03-01T12:00:00Z");

const part = (override: Partial<ImageFilePart> = {}): ImageFilePart => ({
  fieldname: "file",
  mimetype: "image/webp",
  stream: Readable.from([Buffer.from("webp-bytes")]),
  ...override,
});

describe("ProductImageController", () => {
  let spy: ReplySpy;
  let store: InMemoryStore;
  let sut: ProductImageController;

  beforeEach(() => {
    const products = new InMemoryProductRepository([makeProduct({}, PRODUCT)]);
    store = new InMemoryStore();
    spy = new ReplySpy();
    const ids = new SequentialIdGenerator();
    sut = new ProductImageController({
      upload: new UploadProductImage(products, store, ids, new FixedClock(NOW), 100),
      uploadStandalone: new UploadImage(store, ids, 100),
    });
  });

  it("devolve o produto apresentado com o imageUrl novo (200)", async () => {
    const body = await sut.upload({ id: PRODUCT }, part(), spy.reply);

    expect(spy.statusCode).toBe(200);
    expect(body).toMatchObject({
      id: PRODUCT,
      imageUrl: `${InMemoryStore.BASE_URL}/products/id-1.webp`,
      updatedAt: NOW.toISOString(),
    });
    expect(body).not.toHaveProperty("inStock");
    expect(store.files.get("products/id-1.webp")?.body.toString()).toBe("webp-bytes");
  });

  it("sem arquivo → 400 VALIDATION_ERROR no campo file", async () => {
    await sut.upload({ id: PRODUCT }, undefined, spy.reply);

    expect(spy.statusCode).toBe(400);
    expect(spy.body).toMatchObject({
      code: "VALIDATION_ERROR",
      location: "body",
      issues: [{ field: "file" }],
    });
    expect(store.files.size).toBe(0);
  });

  it("arquivo em outro campo → 400, descartando o stream", async () => {
    const stream = Readable.from([Buffer.from("x")]);
    await sut.upload({ id: PRODUCT }, part({ fieldname: "imagem", stream }), spy.reply);

    expect(spy.statusCode).toBe(400);
    await new Promise((resolve) => stream.once("end", resolve));
    expect(store.files.size).toBe(0);
  });

  it("produto inexistente → 404", async () => {
    await sut.upload({ id: MISSING }, part(), spy.reply);

    expect(spy.statusCode).toBe(404);
    expect(spy.body).toMatchObject({ code: "product_not_found" });
  });

  it("tipo não aceito → 422 unsupported_image_type", async () => {
    await sut.upload({ id: PRODUCT }, part({ mimetype: "image/gif" }), spy.reply);

    expect(spy.statusCode).toBe(422);
    expect(spy.body).toMatchObject({ code: "unsupported_image_type" });
  });

  it("acima do limite → 422 image_too_large", async () => {
    await sut.upload(
      { id: PRODUCT },
      part({ stream: Readable.from([Buffer.alloc(101)]) }),
      spy.reply,
    );

    expect(spy.statusCode).toBe(422);
    expect(spy.body).toMatchObject({ code: "image_too_large" });
  });

  describe("uploadStandalone (antes do cadastro)", () => {
    it("201 com key e url, sem mexer em produto", async () => {
      await sut.uploadStandalone(part(), spy.reply);

      expect(spy.statusCode).toBe(201);
      expect(spy.body).toEqual({
        key: "products/id-1.webp",
        url: `${InMemoryStore.BASE_URL}/products/id-1.webp`,
      });
      expect(store.files.get("products/id-1.webp")?.body.toString()).toBe("webp-bytes");
    });

    it("sem arquivo → 400 VALIDATION_ERROR no campo file", async () => {
      await sut.uploadStandalone(undefined, spy.reply);

      expect(spy.statusCode).toBe(400);
      expect(spy.body).toMatchObject({ code: "VALIDATION_ERROR", issues: [{ field: "file" }] });
    });

    it("tipo não aceito → 422 unsupported_image_type", async () => {
      await sut.uploadStandalone(part({ mimetype: "application/pdf" }), spy.reply);

      expect(spy.statusCode).toBe(422);
      expect(spy.body).toMatchObject({ code: "unsupported_image_type" });
    });

    it("acima do limite → 422 image_too_large", async () => {
      await sut.uploadStandalone(part({ stream: Readable.from([Buffer.alloc(101)]) }), spy.reply);

      expect(spy.statusCode).toBe(422);
      expect(spy.body).toMatchObject({ code: "image_too_large" });
    });
  });
});
