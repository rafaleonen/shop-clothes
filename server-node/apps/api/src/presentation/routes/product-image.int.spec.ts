import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { App } from "@/main/types";
import { makeProduct } from "@test/factories/make-product";
import { InMemoryStore } from "@test/fakes/in-memory-store";
import { makeTestApp } from "@test/helpers/make-test-app";
import { makeCategory } from "@test/factories/make-category";
import { InMemoryCategoryRepository } from "@test/repositories/in-memory-category.repository";
import { InMemoryProductRepository } from "@test/repositories/in-memory-product.repository";

const CATEGORY = "00000000-0000-4000-8000-000000000001";
const PRODUCT = "00000000-0000-4000-8000-000000000011";
const MISSING = "00000000-0000-4000-8000-0000000000ff";
const MAX_BYTES = 64;

// FakeTokenGenerator: "fake-token:<aud>:<sub>".
const ADMIN = { authorization: "Bearer fake-token:admin:admin-1" };
const STORE = { authorization: "Bearer fake-token:store:customer-1" };

const BOUNDARY = "----test-boundary";

/** Corpo multipart/form-data com um arquivo (montado à mão: é o que o navegador envia). */
function multipart(file: { field?: string; type: string; content: Buffer; filename?: string }) {
  const head =
    `--${BOUNDARY}\r\n` +
    `Content-Disposition: form-data; name="${file.field ?? "file"}"; filename="${file.filename ?? "foto.webp"}"\r\n` +
    `Content-Type: ${file.type}\r\n\r\n`;
  return {
    headers: { "content-type": `multipart/form-data; boundary=${BOUNDARY}` },
    payload: Buffer.concat([Buffer.from(head), file.content, Buffer.from(`\r\n--${BOUNDARY}--\r\n`)]),
  };
}

describe("POST /products/:id/image", () => {
  let app: App;
  let products: InMemoryProductRepository;
  let store: InMemoryStore;

  beforeEach(async () => {
    products = new InMemoryProductRepository([makeProduct({ categoryId: CATEGORY }, PRODUCT)]);
    store = new InMemoryStore();
    app = await makeTestApp({ repositories: { products }, store, productImageMaxBytes: MAX_BYTES });
  });

  afterEach(() => app.close());

  const upload = (
    body: ReturnType<typeof multipart>,
    { id = PRODUCT, auth = ADMIN }: { id?: string; auth?: Record<string, string> } = {},
  ) =>
    app.inject({
      method: "POST",
      url: `/products/${id}/image`,
      headers: { ...auth, ...body.headers },
      payload: body.payload,
    });

  it("200: sobe o arquivo e devolve o produto com o imageUrl novo", async () => {
    const content = Buffer.from("RIFF....WEBPVP8 ");
    const res = await upload(multipart({ type: "image/webp", content }));

    expect(res.statusCode).toBe(200);
    const body = res.json<{ id: string; imageUrl: string }>();
    expect(body.id).toBe(PRODUCT);
    expect(body.imageUrl).toMatch(
      new RegExp(`^${InMemoryStore.BASE_URL}/products/[0-9a-f-]{36}\\.webp$`),
    );

    const [file] = [...store.files.values()];
    expect(Buffer.from(file?.body ?? []).equals(content)).toBe(true);
    expect(file?.contentType).toBe("image/webp");
    expect((await products.findById(PRODUCT))?.imageUrl?.value).toBe(body.imageUrl);
  });

  it("aparece no GET do catálogo", async () => {
    const { imageUrl } = (
      await upload(multipart({ type: "image/png", content: Buffer.from("png") }))
    ).json<{ imageUrl: string }>();

    const res = await app.inject({ method: "GET", url: `/products/${PRODUCT}` });
    expect(res.json()).toMatchObject({ imageUrl });
  });

  it("aceita exatamente o tamanho máximo", async () => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.alloc(MAX_BYTES) }));
    expect(res.statusCode).toBe(200);
  });

  it("422 image_too_large um byte acima do máximo, sem gravar nada", async () => {
    const res = await upload(
      multipart({ type: "image/webp", content: Buffer.alloc(MAX_BYTES + 1) }),
    );

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "image_too_large" });
    expect(store.files.size).toBe(0);
    expect((await products.findById(PRODUCT))?.imageUrl).toBeNull();
  });

  it("422 image_too_large bem acima do máximo (o multipart não corta o arquivo antes)", async () => {
    const res = await upload(
      multipart({ type: "image/webp", content: Buffer.alloc(MAX_BYTES * 100) }),
    );

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "image_too_large" });
  });

  it("422 unsupported_image_type", async () => {
    const res = await upload(multipart({ type: "image/gif", content: Buffer.from("GIF89a") }));

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "unsupported_image_type" });
  });

  it("422 empty_image", async () => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.alloc(0) }));

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "empty_image" });
  });

  it("400 com o arquivo em outro campo", async () => {
    const res = await upload(
      multipart({ field: "imagem", type: "image/webp", content: Buffer.from("x") }),
    );

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR", issues: [{ field: "file" }] });
  });

  it("400 sem multipart (JSON)", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/products/${PRODUCT}/image`,
      headers: ADMIN,
      payload: { imageUrl: "https://cdn.example.com/a.webp" },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("404 produto inexistente", async () => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.from("x") }), {
      id: MISSING,
    });

    expect(res.statusCode).toBe(404);
    expect(store.files.size).toBe(0);
  });

  it("400 com id que não é uuid", async () => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.from("x") }), {
      id: "nao-e-uuid",
    });

    expect(res.statusCode).toBe(400);
  });

  it.each([
    ["sem token", {}],
    ["token da loja", STORE],
  ])("401 %s", async (_, auth) => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.from("x") }), { auth });

    expect(res.statusCode).toBe(401);
    expect(store.files.size).toBe(0);
  });
});

describe("POST /product/images (antes do cadastro)", () => {
  let app: App;
  let products: InMemoryProductRepository;
  let store: InMemoryStore;

  beforeEach(async () => {
    const categories = new InMemoryCategoryRepository([makeCategory({}, CATEGORY)]);
    products = new InMemoryProductRepository([], categories);
    store = new InMemoryStore();
    app = await makeTestApp({
      repositories: { categories, products },
      store,
      productImageMaxBytes: MAX_BYTES,
    });
  });

  afterEach(() => app.close());

  const upload = (body: ReturnType<typeof multipart>, auth: Record<string, string> = ADMIN) =>
    app.inject({
      method: "POST",
      url: "/product/images",
      headers: { ...auth, ...body.headers },
      payload: body.payload,
    });

  it("201 com key e url; nenhum produto é criado", async () => {
    const content = Buffer.from("png-bytes");
    const res = await upload(multipart({ type: "image/png", content }));

    expect(res.statusCode).toBe(201);
    const { key, url } = res.json<{ key: string; url: string }>();
    expect(key).toMatch(/^products\/[0-9a-f-]{36}\.png$/);
    expect(url).toBe(`${InMemoryStore.BASE_URL}/${key}`);
    expect(Buffer.from(store.files.get(key)?.body ?? []).equals(content)).toBe(true);
    expect(products.items).toHaveLength(0);
  });

  it("fluxo do painel: envia a imagem, cadastra o produto com a url e ela aparece no catálogo", async () => {
    const { url } = (
      await upload(multipart({ type: "image/webp", content: Buffer.from("webp") }))
    ).json<{ url: string }>();

    const created = await app.inject({
      method: "POST",
      url: "/products",
      headers: ADMIN,
      payload: { categoryId: CATEGORY, sku: "CAL-001", name: "Calça", priceCents: 9990, imageUrl: url },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json<{ id: string }>();
    expect(created.json()).toMatchObject({ imageUrl: url });

    const res = await app.inject({ method: "GET", url: `/products/${id}` });
    expect(res.json()).toMatchObject({ imageUrl: url });
  });

  it("422 image_too_large, sem gravar nada", async () => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.alloc(MAX_BYTES + 1) }));

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "image_too_large" });
    expect(store.files.size).toBe(0);
  });

  it("422 unsupported_image_type", async () => {
    const res = await upload(multipart({ type: "image/svg+xml", content: Buffer.from("<svg/>") }));

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "unsupported_image_type" });
  });

  it("400 sem arquivo no campo file", async () => {
    const res = await upload(multipart({ field: "foto", type: "image/webp", content: Buffer.from("x") }));

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR", issues: [{ field: "file" }] });
  });

  it.each([
    ["sem token", {}],
    ["token da loja", STORE],
  ])("401 %s", async (_, auth) => {
    const res = await upload(multipart({ type: "image/webp", content: Buffer.from("x") }), auth);

    expect(res.statusCode).toBe(401);
    expect(store.files.size).toBe(0);
  });
});
