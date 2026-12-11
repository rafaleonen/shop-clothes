import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeCart, makeOrder, makePage } from "../../test/fixtures";
import { setAccessToken } from "../../shared/api";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import { cartKeys, EMPTY_CART } from "../cart";
import { productsKeys } from "../products";
import { useMyOrders, useOrdersPage, usePlaceOrder, useShipOrder } from "./orders.hooks";
import { ordersKeys } from "./orders.keys";

describe("usePlaceOrder", () => {
  it("envia cartão e Idempotency-Key; grava o pedido, esvazia o carrinho e invalida listas e catálogo", async () => {
    let body: unknown;
    let key: string | null = null;
    server.use(
      http.post(api("/orders"), async ({ request }) => {
        body = await request.json();
        key = request.headers.get("Idempotency-Key");
        return HttpResponse.json(makeOrder(), { status: 201 });
      }),
    );
    const { result, queryClient } = renderQueryHook(() => usePlaceOrder());
    queryClient.setQueryData(cartKeys.all, makeCart());
    queryClient.setQueryData(ordersKeys.myList({}), { pages: [], pageParams: [] });
    queryClient.setQueryData(productsKeys.detail(ids.product), { inStock: true });

    await act(() => result.current.mutateAsync({ cardLast4: "0001", idempotencyKey: "chave-1" }));

    expect(body).toEqual({ cardLast4: "0001" });
    expect(key).toBe("chave-1");
    expect(queryClient.getQueryData(ordersKeys.myDetail(ids.order))).toMatchObject({ status: "PENDING" });
    expect(queryClient.getQueryData(cartKeys.all)).toEqual(EMPTY_CART);
    expect(queryClient.getQueryState(ordersKeys.myList({}))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(productsKeys.detail(ids.product))?.isInvalidated).toBe(true);
  });

  it("sem estoque (409): erro e o carrinho fica como estava", async () => {
    server.use(
      http.post(api("/orders"), () =>
        HttpResponse.json({ code: "INSUFFICIENT_STOCK", message: "Sem estoque" }, { status: 409 }),
      ),
    );
    const { result, queryClient } = renderQueryHook(() => usePlaceOrder());
    queryClient.setQueryData(cartKeys.all, makeCart());

    await act(async () => {
      await result.current.mutateAsync({ cardLast4: "0001", idempotencyKey: "k" }).catch(() => {});
    });

    await waitFor(() =>
      expect(result.current.error).toMatchObject({ status: 409, code: "INSUFFICIENT_STOCK" }),
    );
    expect(queryClient.getQueryData(cartKeys.all)).toEqual(makeCart());
  });
});

describe("useMyOrders", () => {
  it("pagina pelo cursor até nextCursor null", async () => {
    const cursors: (string | null)[] = [];
    server.use(
      http.get(api("/orders/me"), ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        cursors.push(cursor);
        return HttpResponse.json(
          cursor ? makePage([makeOrder({ id: ids.product2 })]) : makePage([makeOrder()], "c2"),
        );
      }),
    );
    const { result } = renderQueryHook(() => useMyOrders());
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(() => result.current.fetchNextPage());

    expect(cursors).toEqual([null, "c2"]);
    await waitFor(() => expect(result.current.data?.pages.flatMap((p) => p.items)).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });
});

describe("useMyOrders: pedidos do usuário logado", () => {
  it("busca com o token da loja e manda os filtros", async () => {
    let auth: string | null = null;
    let query: URLSearchParams | null = null;
    server.use(
      http.get(api("/orders/me"), ({ request }) => {
        auth = request.headers.get("Authorization");
        query = new URL(request.url).searchParams;
        return HttpResponse.json(makePage([makeOrder({ status: "PAID" })]));
      }),
    );
    setAccessToken("store", "token-loja");

    const { result } = renderQueryHook(() => useMyOrders({ status: "PAID", pageSize: 5 }));

    await waitFor(() => expect(result.current.data?.pages[0]?.items).toHaveLength(1));
    expect(auth).toBe("Bearer token-loja");
    expect(query!.get("status")).toBe("PAID");
    expect(query!.get("pageSize")).toBe("5");
    expect(query!.has("cursor")).toBe(false);
  });

  it("enabled: false (ninguém logado) não faz requisição", () => {
    // Sem handler: uma requisição faria o MSW falhar o teste.
    const { result } = renderQueryHook(() => useMyOrders({}, { enabled: false }));
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.isPending).toBe(true);
  });

  it("cada filtro tem seu cache", async () => {
    server.use(http.get(api("/orders/me"), () => HttpResponse.json(makePage([makeOrder()]))));
    const { queryClient, result } = renderQueryHook(() => useMyOrders({ status: "DELIVERED" }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(ordersKeys.myList({ status: "DELIVERED" }))).toBeDefined();
    expect(queryClient.getQueryData(ordersKeys.myList({}))).toBeUndefined();
  });
});

describe("useMyOrders: refetchInterval", () => {
  it("decide pelo que já carregou: busca de novo enquanto devolve número e para no false", async () => {
    let calls = 0;
    server.use(
      http.get(api("/orders/me"), () => {
        calls += 1;
        return HttpResponse.json(makePage([makeOrder({ status: calls < 3 ? "PENDING" : "DELIVERED" })]));
      }),
    );
    const seen: string[][] = [];
    renderQueryHook(() =>
      useMyOrders({}, {
        refetchInterval: (orders) => {
          seen.push(orders.map((order) => order.status));
          return orders.some((order) => order.status === "PENDING") ? 20 : false;
        },
      }),
    );

    await waitFor(() => expect(calls).toBe(3));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(calls).toBe(3);
    expect(seen.at(-1)).toEqual(["DELIVERED"]);
  });
});

describe("useOrdersPage (painel)", () => {
  it("manda filtros, busca e cursor com o token admin", async () => {
    let query: URLSearchParams | null = null;
    let auth: string | null = null;
    server.use(
      http.get(api("/orders"), ({ request }) => {
        query = new URL(request.url).searchParams;
        auth = request.headers.get("Authorization");
        return HttpResponse.json(makePage([makeOrder()], "c3"));
      }),
    );
    setAccessToken("admin", "token-admin");

    const { result, queryClient } = renderQueryHook(() =>
      useOrdersPage({ pageSize: 10, status: "PAID", search: "ana", cursor: "c2" }),
    );

    await waitFor(() => expect(result.current.data?.nextCursor).toBe("c3"));
    expect(auth).toBe("Bearer token-admin");
    expect(Object.fromEntries(query!)).toEqual({ pageSize: "10", status: "PAID", search: "ana", cursor: "c2" });
    // Fica sob as listas do painel: invalidar `lists()` pega as páginas também.
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ordersKeys.lists() }),
    ).toHaveLength(1);
  });
});

describe("useShipOrder (painel)", () => {
  it("POST com o token admin; grava o detalhe e invalida as listas e o histórico", async () => {
    let auth: string | null = null;
    server.use(
      http.post(api("/orders/:id/ship"), ({ request }) => {
        auth = request.headers.get("Authorization");
        return HttpResponse.json(makeOrder({ status: "SHIPPED" }));
      }),
    );
    setAccessToken("admin", "token-admin");
    const { result, queryClient } = renderQueryHook(() => useShipOrder());
    queryClient.setQueryData(ordersKeys.page({ pageSize: 10 }), makePage([]));
    queryClient.setQueryData(ordersKeys.history(ids.order), []);

    await act(() => result.current.mutateAsync(ids.order));

    expect(auth).toBe("Bearer token-admin");
    expect(queryClient.getQueryData(ordersKeys.detail(ids.order))).toMatchObject({ status: "SHIPPED" });
    expect(queryClient.getQueryState(ordersKeys.page({ pageSize: 10 }))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(ordersKeys.history(ids.order))?.isInvalidated).toBe(true);
  });

  it("erro (409): também invalida as listas (o status na tela estava velho)", async () => {
    server.use(
      http.post(api("/orders/:id/ship"), () =>
        HttpResponse.json({ code: "invalid_order_transition", message: "x" }, { status: 409 }),
      ),
    );
    const { result, queryClient } = renderQueryHook(() => useShipOrder());
    queryClient.setQueryData(ordersKeys.page({ pageSize: 10 }), makePage([]));

    await act(() => result.current.mutateAsync(ids.order).catch(() => undefined));

    await waitFor(() =>
      expect(result.current.error).toMatchObject({ status: 409, code: "invalid_order_transition" }),
    );
    expect(queryClient.getQueryState(ordersKeys.page({ pageSize: 10 }))?.isInvalidated).toBe(true);
  });
});
