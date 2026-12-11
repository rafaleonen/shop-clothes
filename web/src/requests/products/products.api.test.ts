// @vitest-environment node
// FormData do jsdom não é aceito pelo fetch do Node: o upload roda no ambiente node.
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { setAccessToken } from "../../shared/api";
import { ids, makeProduct } from "../../test/fixtures";
import { api, server } from "../../test/server";
import { uploadImage, uploadProductImage } from "./products.api";

describe("upload de imagem", () => {
  it("uploadImage manda o arquivo no campo file com o token admin", async () => {
    let file: FormDataEntryValue | null = null;
    let auth: string | null = null;
    server.use(
      http.post(api("/product/images"), async ({ request }) => {
        auth = request.headers.get("Authorization");
        file = (await request.formData()).get("file");
        return HttpResponse.json({ imageUrl: "http://img/a.webp" }, { status: 201 });
      }),
    );
    setAccessToken("admin", "token-admin");

    await uploadImage(new File(["abc"], "a.webp", { type: "image/webp" }));

    expect(auth).toBe("Bearer token-admin");
    expect(file).toBeInstanceOf(File);
    expect((file as unknown as File).name).toBe("a.webp");
  });

  it("uploadProductImage envia para o produto", async () => {
    let id = "";
    server.use(
      http.post(api("/products/:id/image"), ({ params }) => {
        id = String(params.id);
        return HttpResponse.json(makeProduct({ imageUrl: "http://img/b.webp" }));
      }),
    );

    const product = await uploadProductImage({ id: ids.product, file: new File(["x"], "b.webp") });

    expect(id).toBe(ids.product);
    expect(product.imageUrl).toBe("http://img/b.webp");
  });
});
