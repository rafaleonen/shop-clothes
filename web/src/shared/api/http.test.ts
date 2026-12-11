// @vitest-environment node
// Ambiente node: o FormData do jsdom não é aceito pelo fetch do Node (undici).
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { api, server } from "../../test/server";
import { makeSession } from "../../test/fixtures";
import { ApiError } from "./api-error";
import { apiRequest, refreshSession } from "./http";
import { getAccessToken, onSessionExpired, setAccessToken } from "./tokens";

describe("apiRequest", () => {
  it("monta a URL com a query e omite valores vazios", async () => {
    let url: URL | undefined;
    server.use(
      http.get(api("/products"), ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json([]);
      }),
    );

    await apiRequest("/products", {
      query: { pageSize: 5, categoryId: undefined, cursor: null, q: "", active: false },
    });

    expect(url?.searchParams.toString()).toBe("pageSize=5&active=false");
  });

  it("envia objeto como JSON, com Content-Type", async () => {
    let contentType: string | null = null;
    let body: unknown;
    server.use(
      http.post(api("/cart/items"), async ({ request }) => {
        contentType = request.headers.get("content-type");
        body = await request.json();
        return HttpResponse.json({ ok: true });
      }),
    );

    await apiRequest("/cart/items", { method: "POST", body: { quantity: 2 } });

    expect(contentType).toBe("application/json");
    expect(body).toEqual({ quantity: 2 });
  });

  it("envia FormData como multipart, sem forçar JSON", async () => {
    let contentType: string | null = null;
    let fileName: string | undefined;
    server.use(
      http.post(api("/product/images"), async ({ request }) => {
        contentType = request.headers.get("content-type");
        const file = (await request.formData()).get("file");
        fileName = file instanceof File ? file.name : undefined;
        return HttpResponse.json({ key: "k", url: "u" }, { status: 201 });
      }),
    );

    const form = new FormData();
    form.append("file", new File(["x"], "tenis.webp", { type: "image/webp" }));
    await apiRequest("/product/images", { method: "POST", body: form });

    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(fileName).toBe("tenis.webp");
  });

  it("repassa headers extras", async () => {
    let key: string | null = null;
    server.use(
      http.post(api("/orders"), ({ request }) => {
        key = request.headers.get("idempotency-key");
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    await apiRequest("/orders", { method: "POST", headers: { "Idempotency-Key": "k-1" } });

    expect(key).toBe("k-1");
  });

  it("manda o Bearer só com audience e token", async () => {
    const auth: (string | null)[] = [];
    server.use(
      http.get(api("/users/me"), ({ request }) => {
        auth.push(request.headers.get("authorization"));
        return HttpResponse.json({});
      }),
    );
    setAccessToken("store", "token-store");

    await apiRequest("/users/me", { audience: "store" });
    await apiRequest("/users/me");

    expect(auth).toEqual(["Bearer token-store", null]);
  });

  it("usa o token da audience pedida", async () => {
    let auth: string | null = null;
    server.use(
      http.get(api("/users"), ({ request }) => {
        auth = request.headers.get("authorization");
        return HttpResponse.json({});
      }),
    );
    setAccessToken("store", "token-store");
    setAccessToken("admin", "token-admin");

    await apiRequest("/users", { audience: "admin" });

    expect(auth).toBe("Bearer token-admin");
  });

  it("devolve undefined no 204", async () => {
    server.use(http.delete(api("/cart"), () => new HttpResponse(null, { status: 204 })));

    await expect(apiRequest("/cart", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("transforma resposta fora de 2xx em ApiError com code, field e issues", async () => {
    server.use(
      http.post(api("/products"), () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            message: "Dados inválidos",
            location: "body",
            issues: [{ field: "priceCents", message: "Obrigatório" }],
          },
          { status: 400 },
        ),
      ),
      http.post(api("/categories"), () =>
        HttpResponse.json(
          { code: "slug_taken", message: "Slug já em uso", field: "slug" },
          { status: 409 },
        ),
      ),
    );

    const validation = await apiRequest("/products", { method: "POST", body: {} }).catch((e) => e);
    expect(validation).toBeInstanceOf(ApiError);
    expect(validation).toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Dados inválidos",
      issues: [{ field: "priceCents", message: "Obrigatório" }],
    });

    const conflict = await apiRequest("/categories", { method: "POST", body: {} }).catch((e) => e);
    expect(conflict).toMatchObject({ status: 409, code: "slug_taken", field: "slug" });
  });

  it("erro sem corpo JSON vira ApiError genérico", async () => {
    server.use(http.get(api("/health"), () => new HttpResponse("boom", { status: 502 })));

    const error = await apiRequest("/health").catch((e) => e);

    expect(error).toMatchObject({ status: 502, code: "UNKNOWN_ERROR", message: "Erro 502 na API" });
  });
});

describe("refresh no 401", () => {
  it("renova o token e repete a requisição uma vez", async () => {
    const auth: (string | null)[] = [];
    server.use(
      http.get(api("/users/me"), ({ request }) => {
        const header = request.headers.get("authorization");
        auth.push(header);
        return header === "Bearer novo"
          ? HttpResponse.json({ name: "Maria" })
          : HttpResponse.json({ code: "unauthorized", message: "x" }, { status: 401 });
      }),
      http.post(api("/sessions/store/refresh"), () =>
        HttpResponse.json(makeSession({}, "novo")),
      ),
    );
    setAccessToken("store", "velho");

    const me = await apiRequest("/users/me", { audience: "store" });

    expect(me).toEqual({ name: "Maria" });
    expect(auth).toEqual(["Bearer velho", "Bearer novo"]);
    expect(getAccessToken("store")).toBe("novo");
  });

  it("vários 401 ao mesmo tempo dividem um só refresh", async () => {
    let refreshes = 0;
    server.use(
      http.get(api("/cart"), ({ request }) =>
        request.headers.get("authorization") === "Bearer novo"
          ? HttpResponse.json({ items: [], totalQuantity: 0 })
          : HttpResponse.json({ code: "unauthorized", message: "x" }, { status: 401 }),
      ),
      http.post(api("/sessions/store/refresh"), async () => {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return HttpResponse.json(makeSession({}, "novo"));
      }),
    );
    setAccessToken("store", "velho");

    await Promise.all([
      apiRequest("/cart", { audience: "store" }),
      apiRequest("/cart", { audience: "store" }),
      apiRequest("/cart", { audience: "store" }),
    ]);

    expect(refreshes).toBe(1);
  });

  it("refresh recusado com sessão ativa: limpa o token, avisa a expiração e lança o 401", async () => {
    server.use(
      http.get(api("/cart"), () =>
        HttpResponse.json({ code: "unauthorized", message: "Não autenticado" }, { status: 401 }),
      ),
      http.post(api("/sessions/store/refresh"), () =>
        HttpResponse.json({ code: "invalid_refresh_token", message: "x" }, { status: 401 }),
      ),
    );
    setAccessToken("store", "velho");
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    const error = await apiRequest("/cart", { audience: "store" }).catch((e) => e);
    unsubscribe();

    expect(error).toMatchObject({ status: 401 });
    expect(getAccessToken("store")).toBeNull();
    expect(listener).toHaveBeenCalledExactlyOnceWith("store");
  });

  it("refresh recusado sem token antes (ninguém logado) não avisa expiração", async () => {
    server.use(
      http.post(api("/sessions/store/refresh"), () =>
        HttpResponse.json({ code: "invalid_refresh_token", message: "x" }, { status: 401 }),
      ),
    );
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    const session = await refreshSession("store");
    unsubscribe();

    expect(session).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it("sem audience, o 401 não tenta refresh", async () => {
    let refreshes = 0;
    server.use(
      http.get(api("/products"), () =>
        HttpResponse.json({ code: "unauthorized", message: "x" }, { status: 401 }),
      ),
      http.post(api("/sessions/store/refresh"), () => {
        refreshes += 1;
        return HttpResponse.json(makeSession());
      }),
    );

    await expect(apiRequest("/products")).rejects.toMatchObject({ status: 401 });
    expect(refreshes).toBe(0);
  });

  it("falha de rede no refresh não conta como sessão expirada", async () => {
    server.use(http.post(api("/sessions/store/refresh"), () => HttpResponse.error()));
    setAccessToken("store", "velho");
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    const session = await refreshSession("store");
    unsubscribe();

    expect(session).toBeNull();
    expect(listener).not.toHaveBeenCalled();
    expect(getAccessToken("store")).toBe("velho");
  });
});
