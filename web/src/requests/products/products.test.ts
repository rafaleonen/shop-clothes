import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeCatalogProduct, makePage, makeProduct } from "../../test/fixtures";
import { setAccessToken } from "../../shared/api";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import { useProduct, useProductBySku, useProductsPage, useUpdateProduct } from "./products.hooks";
import { productsKeys } from "./products.keys";

describe("products", () => {
  it("useProduct busca sem token (catálogo é público)", async () => {
    let auth: string | null = "x";
    server.use(
      http.get(api("/products/:id"), ({ request }) => {
        auth = request.headers.get("Authorization");
        return HttpResponse.json(makeCatalogProduct());
      }),
    );
    const { result } = renderQueryHook(() => useProduct(ids.product));

    await waitFor(() => expect(result.current.data?.inStock).toBe(true));
    expect(auth).toBeNull();
  });

  it("useProduct com id vazio não busca", () => {
    const { result } = renderQueryHook(() => useProduct(""));
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("useProductBySku normaliza para maiúsculas", async () => {
    let sku = "";
    server.use(
      http.get(api("/products/sku/:sku"), ({ params }) => {
        sku = String(params.sku);
        return HttpResponse.json(makeCatalogProduct());
      }),
    );
    const { result, queryClient } = renderQueryHook(() => useProductBySku("  tenis-volt-runner "));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(sku).toBe("TENIS-VOLT-RUNNER");
    expect(queryClient.getQueryData(productsKeys.bySku("TENIS-VOLT-RUNNER"))).toBeDefined();
  });

  it("alterar invalida tudo de products (o detalhe do catálogo tem inStock)", async () => {
    let body: unknown;
    server.use(
      http.patch(api("/products/:id"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeProduct({ priceCents: 59900 }));
      }),
    );
    const { result, queryClient } = renderQueryHook(() => useUpdateProduct());
    queryClient.setQueryData(productsKeys.detail(ids.product), makeCatalogProduct());
    queryClient.setQueryData(productsKeys.list({}), { pages: [], pageParams: [] });

    await act(() => result.current.mutateAsync({ id: ids.product, input: { priceCents: 59900 } }));

    expect(body).toEqual({ priceCents: 59900 });
    // Não sobrescreve o detalhe com o produto sem inStock.
    expect(queryClient.getQueryData(productsKeys.detail(ids.product))).toMatchObject({ inStock: true });
    expect(queryClient.getQueryState(productsKeys.detail(ids.product))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(productsKeys.list({}))?.isInvalidated).toBe(true);
  });
});

describe("useProductsPage", () => {
  it("manda busca, filtro e cursor; fica sob as listas para invalidar junto", async () => {
    let query: URLSearchParams | null = null;
    server.use(
      http.get(api("/products"), ({ request }) => {
        query = new URL(request.url).searchParams;
        return HttpResponse.json(makePage([makeCatalogProduct()], "c3"));
      }),
    );

    const { result, queryClient } = renderQueryHook(() =>
      useProductsPage({ pageSize: 8, search: "tenis", categoryId: ids.category, cursor: "c2" }),
    );

    await waitFor(() => expect(result.current.data?.nextCursor).toBe("c3"));
    expect(Object.fromEntries(query!)).toEqual({
      pageSize: "8",
      search: "tenis",
      categoryId: ids.category,
      cursor: "c2",
    });
    expect(queryClient.getQueryCache().findAll({ queryKey: productsKeys.lists() })).toHaveLength(1);
  });
});

describe("useProductsPage: token", () => {
  it.each([
    ["sem loadStock: público, sem token", {}, null],
    ["com loadStock: token do painel (a API exige admin)", { loadStock: "true" as const }, "Bearer token-admin"],
  ])("%s", async (_, params, expected) => {
    let auth: string | null = "x";
    server.use(
      http.get(api("/products"), ({ request }) => {
        auth = request.headers.get("Authorization");
        return HttpResponse.json(makePage([]));
      }),
    );
    setAccessToken("admin", "token-admin");

    const { result } = renderQueryHook(() => useProductsPage({ pageSize: 6, ...params }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(auth).toBe(expected);
  });
});
