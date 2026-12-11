import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { setAccessToken } from "../../shared/api";
import { ids, makePage, makeStockLevel } from "../../test/fixtures";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import { productsKeys } from "../products";
import {
  useRestockStock,
  useRestockStockBatch,
  useStockList,
  useStockOverview,
  useWriteOffStock,
} from "./stock.hooks";
import { stockKeys } from "./stock.keys";

describe("useStockList", () => {
  it("junta os ids por vírgula", async () => {
    let query: string | null = null;
    server.use(
      http.get(api("/stock"), ({ request }) => {
        query = new URL(request.url).searchParams.get("productIds");
        return HttpResponse.json([makeStockLevel(), makeStockLevel({ productId: ids.product2 })]);
      }),
    );
    const { result } = renderQueryHook(() => useStockList([ids.product, ids.product2]));

    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(query).toBe(`${ids.product},${ids.product2}`);
  });

  it("sem ids não faz requisição", () => {
    // Sem handler: uma requisição faria o MSW falhar o teste.
    const { result } = renderQueryHook(() => useStockList([]));
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("ajuste de estoque", () => {
  it.each([
    ["restock", useRestockStock],
    ["write-off", useWriteOffStock],
  ] as const)("%s grava o saldo e invalida listas, extrato e catálogo", async (action, useHook) => {
    let body: unknown;
    server.use(
      http.post(api(`/stock/:productId/${action}`), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeStockLevel({ onHand: 15, available: 13 }));
      }),
    );
    const { result, queryClient } = renderQueryHook(() => useHook());
    queryClient.setQueryData(stockKeys.list([ids.product]), [makeStockLevel()]);
    queryClient.setQueryData(stockKeys.movements(ids.product, {}), { pages: [], pageParams: [] });
    queryClient.setQueryData(stockKeys.movements(ids.product2, {}), { pages: [], pageParams: [] });
    queryClient.setQueryData(productsKeys.detail(ids.product), {});

    await act(() => result.current.mutateAsync({ productId: ids.product, quantity: 5 }));

    expect(body).toEqual({ quantity: 5 });
    expect(queryClient.getQueryData(stockKeys.detail(ids.product))).toMatchObject({ onHand: 15 });
    expect(queryClient.getQueryState(stockKeys.list([ids.product]))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(stockKeys.movements(ids.product, {}))?.isInvalidated).toBe(true);
    // O extrato de outro produto não muda.
    expect(queryClient.getQueryState(stockKeys.movements(ids.product2, {}))?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(productsKeys.detail(ids.product))?.isInvalidated).toBe(true);
  });
});

describe("useStockOverview (GET /stock/overview)", () => {
  it("manda busca, cursor e pageSize com o token admin", async () => {
    let query: URLSearchParams | null = null;
    let auth: string | null = null;
    server.use(
      http.get(api("/stock/overview"), ({ request }) => {
        query = new URL(request.url).searchParams;
        auth = request.headers.get("Authorization");
        return HttpResponse.json(
          makePage(
            [
              {
                ...makeStockLevel(),
                product: {
                  id: ids.product,
                  sku: "TENIS-VOLT-RUNNER",
                  name: "Tênis",
                  priceCents: 9990,
                  imageUrl: null,
                  active: true,
                },
              },
            ],
            "c3",
          ),
        );
      }),
    );
    setAccessToken("admin", "token-admin");

    const { result } = renderQueryHook(() => useStockOverview({ pageSize: 8, search: "ten", cursor: "c2" }));

    await waitFor(() => expect(result.current.data?.nextCursor).toBe("c3"));
    expect(auth).toBe("Bearer token-admin");
    expect(Object.fromEntries(query!)).toEqual({ pageSize: "8", search: "ten", cursor: "c2" });
  });

  it("um ajuste de estoque invalida as páginas da listagem", async () => {
    server.use(
      http.post(api("/stock/:productId/restock"), () => HttpResponse.json(makeStockLevel({ onHand: 15 }))),
    );
    const { result, queryClient } = renderQueryHook(() => useRestockStock());
    queryClient.setQueryData(stockKeys.overview({ pageSize: 8 }), makePage([]));

    await act(() => result.current.mutateAsync({ productId: ids.product, quantity: 5 }));

    expect(queryClient.getQueryState(stockKeys.overview({ pageSize: 8 }))?.isInvalidated).toBe(true);
  });
});

describe("useRestockStockBatch (POST /stock/restock/batch)", () => {
  it("manda os itens com o token admin, grava cada saldo e invalida listas, extratos e produtos", async () => {
    let body: unknown = null;
    let auth: string | null = null;
    server.use(
      http.post(api("/stock/restock/batch"), async ({ request }) => {
        body = await request.json();
        auth = request.headers.get("Authorization");
        return HttpResponse.json([
          makeStockLevel({ productId: ids.product, onHand: 15 }),
          makeStockLevel({ productId: ids.product2, onHand: 4 }),
        ]);
      }),
    );
    setAccessToken("admin", "token-admin");
    const { result, queryClient } = renderQueryHook(() => useRestockStockBatch());
    queryClient.setQueryData(stockKeys.overview({ pageSize: 8 }), makePage([]));
    queryClient.setQueryData(stockKeys.movements(ids.product2, {}), { pages: [], pageParams: [] });
    queryClient.setQueryData(productsKeys.detail(ids.product), {});

    await act(() =>
      result.current.mutateAsync({
        items: [
          { productId: ids.product, quantity: 5 },
          { productId: ids.product2, quantity: 1 },
        ],
      }),
    );

    expect(auth).toBe("Bearer token-admin");
    expect(body).toEqual({
      items: [
        { productId: ids.product, quantity: 5 },
        { productId: ids.product2, quantity: 1 },
      ],
    });
    expect(queryClient.getQueryData(stockKeys.detail(ids.product2))).toMatchObject({ onHand: 4 });
    expect(queryClient.getQueryState(stockKeys.overview({ pageSize: 8 }))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(stockKeys.movements(ids.product2, {}))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(productsKeys.detail(ids.product))?.isInvalidated).toBe(true);
  });
});
