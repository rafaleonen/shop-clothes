import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { setAccessToken } from "../../shared/api";
import { ids, makeCart } from "../../test/fixtures";
import type { Cart } from "./cart.types";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import {
  useAddCartItem,
  useCart,
  useCartEditor,
  useClearCart,
  useRemoveCartItem,
} from "./cart.hooks";
import { cartKeys, EMPTY_CART } from "./cart.keys";

describe("cart", () => {
  it("useCart busca com o token da loja", async () => {
    let auth: string | null = null;
    server.use(
      http.get(api("/cart"), ({ request }) => {
        auth = request.headers.get("Authorization");
        return HttpResponse.json(makeCart());
      }),
    );
    setAccessToken("store", "token-loja");

    const { result } = renderQueryHook(() => useCart());

    await waitFor(() => expect(result.current.data?.totalQuantity).toBe(1));
    expect(auth).toBe("Bearer token-loja");
  });

  it("adicionar grava o carrinho devolvido no cache, sem refetch", async () => {
    let gets = 0;
    let body: unknown;
    server.use(
      http.get(api("/cart"), () => {
        gets += 1;
        return HttpResponse.json(makeCart());
      }),
      http.post(api("/cart/items"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeCart({ totalQuantity: 3, items: [{ productId: ids.product, quantity: 3 }] }));
      }),
    );
    setAccessToken("store", "t");
    const { result } = renderQueryHook(() => ({ cart: useCart(), add: useAddCartItem() }));
    await waitFor(() => expect(result.current.cart.isSuccess).toBe(true));

    await act(() => result.current.add.mutateAsync({ productId: ids.product, quantity: 2 }));

    expect(body).toEqual({ productId: ids.product, quantity: 2 });
    expect(result.current.cart.data?.totalQuantity).toBe(3);
    expect(gets).toBe(1);
  });

  it("remover chama DELETE do item com o id na URL", async () => {
    let path = "";
    server.use(
      http.delete(api("/cart/items/:productId"), ({ params }) => {
        path = String(params.productId);
        return HttpResponse.json(EMPTY_CART);
      }),
    );
    const { result, queryClient } = renderQueryHook(() => useRemoveCartItem());

    await act(() => result.current.mutateAsync(ids.product));

    expect(path).toBe(ids.product);
    expect(queryClient.getQueryData(cartKeys.all)).toEqual(EMPTY_CART);
  });

  it("esvaziar (204) grava o carrinho vazio", async () => {
    server.use(http.delete(api("/cart"), () => new HttpResponse(null, { status: 204 })));
    const { result, queryClient } = renderQueryHook(() => useClearCart());
    queryClient.setQueryData(cartKeys.all, makeCart());

    await act(() => result.current.mutateAsync());

    expect(queryClient.getQueryData(cartKeys.all)).toEqual(EMPTY_CART);
  });
});

describe("useCartEditor", () => {
  const cartOf = (...lines: [string, number][]): Cart => ({
    items: lines.map(([productId, quantity]) => ({ productId, quantity })),
    totalQuantity: lines.reduce((sum, [, quantity]) => sum + quantity, 0),
  });

  /**
   * Carrinho da API com estado: PATCH e DELETE alteram e devolvem o carrinho inteiro.
   * `gate` segura a resposta do próximo PATCH até ser liberada.
   */
  function cartServer(initial: Cart) {
    let state = initial;
    const writes: string[] = [];
    let gate: Promise<void> | null = null;
    const toCart = () => structuredClone(state);
    server.use(
      http.get(api("/cart"), () => HttpResponse.json(toCart())),
      http.patch(api("/cart/items/:productId"), async ({ params, request }) => {
        const { quantity } = (await request.json()) as { quantity: number };
        const productId = String(params.productId);
        writes.push(`PATCH ${productId} ${quantity}`);
        const items = state.items.map((item) => (item.productId === productId ? { ...item, quantity } : item));
        state = { items, totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0) };
        const response = toCart();
        if (gate) {
          const wait = gate;
          gate = null;
          await wait;
        }
        return HttpResponse.json(response);
      }),
      http.delete(api("/cart/items/:productId"), ({ params }) => {
        writes.push(`DELETE ${String(params.productId)}`);
        const items = state.items.filter((item) => item.productId !== params.productId);
        state = { items, totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0) };
        return HttpResponse.json(toCart());
      }),
    );
    return {
      writes,
      /** Segura a próxima resposta de PATCH; chame a função devolvida para liberar. */
      holdNextPatch() {
        let release = () => {};
        gate = new Promise((resolve) => (release = resolve));
        return () => release();
      },
    };
  }

  function renderEditor(cart: Cart, delayMs = 30) {
    const rendered = renderQueryHook(() => useCartEditor({ delayMs }));
    rendered.queryClient.setQueryData(cartKeys.all, cart);
    return rendered;
  }

  it("muda o cache na hora e manda só a última quantidade depois do debounce", async () => {
    const { writes } = cartServer(cartOf([ids.product, 1]));
    const { result, queryClient } = renderEditor(cartOf([ids.product, 1]));

    act(() => {
      result.current.setQuantity(ids.product, 2);
      result.current.setQuantity(ids.product, 3);
      result.current.setQuantity(ids.product, 4);
    });

    // Antes de qualquer resposta.
    expect(queryClient.getQueryData(cartKeys.all)).toEqual(cartOf([ids.product, 4]));
    expect(writes).toEqual([]);

    await waitFor(() => expect(writes).toEqual([`PATCH ${ids.product} 4`]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(queryClient.getQueryData(cartKeys.all)).toEqual(cartOf([ids.product, 4]));
  });

  it("resposta que chega com outra alteração pendente não sobrescreve a tela", async () => {
    const initial = cartOf([ids.product, 1], [ids.product2, 1]);
    const api = cartServer(initial);
    const { result, queryClient } = renderEditor(initial, 10);
    const snapshots: unknown[] = [];
    queryClient.getQueryCache().subscribe(() => snapshots.push(queryClient.getQueryData(cartKeys.all)));

    const release = api.holdNextPatch();
    act(() => result.current.setQuantity(ids.product, 2));
    await waitFor(() => expect(api.writes).toHaveLength(1));
    act(() => result.current.setQuantity(ids.product2, 5));
    // A 1ª resposta (produto2 ainda 1 na API) chega com a 2ª alteração pendente.
    release();

    await waitFor(() => expect(api.writes).toHaveLength(2));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    const afterSecondEdit = snapshots.slice(
      snapshots.findIndex((cart) => (cart as Cart | undefined)?.totalQuantity === 7),
    );
    expect(afterSecondEdit.every((cart) => (cart as Cart).totalQuantity === 7)).toBe(true);
    expect(queryClient.getQueryData(cartKeys.all)).toEqual(cartOf([ids.product, 2], [ids.product2, 5]));
  });

  it("removeItem tira a linha na hora e manda o DELETE sem debounce", async () => {
    const initial = cartOf([ids.product, 2], [ids.product2, 1]);
    const { writes } = cartServer(initial);
    const { result, queryClient } = renderEditor(initial, 60_000);

    act(() => result.current.removeItem(ids.product));

    expect(queryClient.getQueryData(cartKeys.all)).toEqual(cartOf([ids.product2, 1]));
    await waitFor(() => expect(writes).toEqual([`DELETE ${ids.product}`]));
  });

  it("remover cancela a quantidade que esperava o debounce", async () => {
    const { writes } = cartServer(cartOf([ids.product, 1]));
    const { result } = renderEditor(cartOf([ids.product, 1]), 10);

    act(() => {
      result.current.setQuantity(ids.product, 3);
      result.current.removeItem(ids.product);
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(writes).toEqual([`DELETE ${ids.product}`]);
  });

  it("erro: preenche error e busca o carrinho de novo (volta ao da API)", async () => {
    server.use(
      http.get(api("/cart"), () => HttpResponse.json(makeCart())),
      http.patch(api("/cart/items/:productId"), () =>
        HttpResponse.json({ code: "INTERNAL", message: "Falhou" }, { status: 500 }),
      ),
    );
    const { result, queryClient } = renderQueryHook(() => ({
      editor: useCartEditor({ delayMs: 10 }),
      cart: useCart(),
    }));
    await waitFor(() => expect(result.current.cart.isSuccess).toBe(true));

    act(() => result.current.editor.setQuantity(ids.product, 7));
    expect(result.current.cart.data?.totalQuantity).toBe(7);

    await waitFor(() => expect(result.current.editor.error?.message).toBe("Falhou"));
    await waitFor(() => expect(queryClient.getQueryData(cartKeys.all)).toEqual(makeCart()));

    // A próxima alteração limpa o erro.
    act(() => result.current.editor.setQuantity(ids.product, 2));
    expect(result.current.editor.error).toBeNull();
    // Não deixa envio pendente vazar para o próximo teste.
    await act(() => result.current.editor.flush());
  });

  it("flush manda o que está esperando e aguarda as respostas", async () => {
    const initial = cartOf([ids.product, 1], [ids.product2, 1]);
    const { writes } = cartServer(initial);
    const { result, queryClient } = renderEditor(initial, 60_000);

    act(() => {
      result.current.setQuantity(ids.product, 2);
      result.current.setQuantity(ids.product2, 3);
    });
    let ok = false;
    await act(async () => {
      ok = await result.current.flush();
    });

    expect(ok).toBe(true);
    // Saem juntas: a ordem de chegada não é garantida.
    expect([...writes].sort()).toEqual([`PATCH ${ids.product} 2`, `PATCH ${ids.product2} 3`]);
    expect(queryClient.isMutating()).toBe(0);
  });

  it("flush devolve false se alguma alteração falhou", async () => {
    server.use(
      http.get(api("/cart"), () => HttpResponse.json(makeCart())),
      http.patch(api("/cart/items/:productId"), () =>
        HttpResponse.json({ code: "NOT_FOUND", message: "x" }, { status: 404 }),
      ),
    );
    const { result } = renderEditor(makeCart(), 60_000);

    act(() => result.current.setQuantity(ids.product, 2));
    let ok = true;
    await act(async () => {
      ok = await result.current.flush();
    });

    expect(ok).toBe(false);
  });

  it("ao desmontar, manda o que estava esperando", async () => {
    const { writes } = cartServer(cartOf([ids.product, 1]));
    const { result, unmount } = renderEditor(cartOf([ids.product, 1]), 60_000);

    act(() => result.current.setQuantity(ids.product, 6));
    unmount();

    await waitFor(() => expect(writes).toEqual([`PATCH ${ids.product} 6`]));
  });
});
