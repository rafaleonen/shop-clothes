import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addCartItem,
  clearCart,
  removeCartItem,
  updateCartItem,
} from "./cart.api";
import { cartKeys, EMPTY_CART } from "./cart.keys";
import { cartQueryOptions } from "./cart.queries";
import type { Cart } from "./cart.types";

/** `enabled: false` enquanto não há ninguém logado na loja (a rota exige o token). */
export function useCart({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...cartQueryOptions(), enabled });
}

/** A API devolve o carrinho inteiro: grava direto no cache, sem refetch. */
function useCartMutation<TInput>(mutationFn: (input: TInput) => Promise<Cart>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (cart) => queryClient.setQueryData(cartKeys.all, cart),
  });
}

/** Adiciona ou soma à quantidade que já está no carrinho. */
export function useAddCartItem() {
  return useCartMutation(addCartItem);
}

export function useUpdateCartItem() {
  return useCartMutation(updateCartItem);
}

export function useRemoveCartItem() {
  return useCartMutation(removeCartItem);
}

export function useClearCart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clearCart,
    onSuccess: () => queryClient.setQueryData(cartKeys.all, EMPTY_CART),
  });
}

/** Espera depois do último clique antes de mandar a quantidade para a API. */
export const CART_SYNC_DELAY_MS = 400;

/** Carrinho com a quantidade do produto trocada (`0` remove a linha). */
function withQuantity(cart: Cart, productId: string, quantity: number): Cart {
  const items =
    quantity > 0
      ? cart.items.map((item) =>
          item.productId === productId ? { ...item, quantity } : item,
        )
      : cart.items.filter((item) => item.productId !== productId);
  return {
    items,
    totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

const ignore = () => {};

/**
 * Edição do carrinho sem esperar a API. A tela muda na hora (cache otimista):
 * - `setQuantity` agrupa os cliques e manda só a última quantidade de cada produto,
 *   `delayMs` depois do último;
 * - `removeItem` manda na hora;
 * - `flush` manda o que estiver esperando e aguarda tudo terminar (use antes do
 *   checkout); devolve `false` se alguma alteração falhou.
 *
 * Uma resposta só é gravada no cache se for a última alteração pendente: com outra a
 * caminho, ela já está desatualizada. Em erro, o carrinho é buscado de novo (volta ao
 * que está na API) e `error` fica preenchido até a próxima alteração.
 * Ao desmontar, o que estiver esperando é enviado.
 */
export function useCartEditor({ delayMs = CART_SYNC_DELAY_MS } = {}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<Error | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pendingQuantities = useRef(new Map<string, number>());
  const inflight = useRef(new Set<Promise<unknown>>());

  const mutationOptions = {
    mutationKey: cartKeys.all,
    onSuccess: (cart: Cart) => {
      const last =
        timers.current.size === 0 &&
        queryClient.isMutating({ mutationKey: cartKeys.all }) <= 1;
      if (last) queryClient.setQueryData(cartKeys.all, cart);
    },
    onError: (mutationError: Error) => {
      setError(mutationError);
      void queryClient.invalidateQueries({ queryKey: cartKeys.all });
    },
  };
  const { mutateAsync: update } = useMutation({
    ...mutationOptions,
    mutationFn: updateCartItem,
  });
  const { mutateAsync: remove } = useMutation({
    ...mutationOptions,
    mutationFn: removeCartItem,
  });

  const track = useCallback((request: Promise<unknown>) => {
    inflight.current.add(request);
    request.then(ignore, ignore).finally(() => inflight.current.delete(request));
    return request;
  }, []);

  /** Manda agora a quantidade que estava esperando o debounce. */
  const sendPending = useCallback(
    (productId: string) => {
      clearTimeout(timers.current.get(productId));
      timers.current.delete(productId);
      const quantity = pendingQuantities.current.get(productId);
      pendingQuantities.current.delete(productId);
      if (quantity === undefined) return;
      track(update({ productId, quantity })).catch(ignore);
    },
    [track, update],
  );

  const applyOptimistic = useCallback(
    (productId: string, quantity: number) => {
      setError(null);
      // Um GET em andamento traria o carrinho antigo por cima do otimista.
      void queryClient.cancelQueries({ queryKey: cartKeys.all });
      queryClient.setQueryData<Cart>(
        cartKeys.all,
        (cart) => cart && withQuantity(cart, productId, quantity),
      );
    },
    [queryClient],
  );

  const setQuantity = useCallback(
    (productId: string, quantity: number) => {
      applyOptimistic(productId, quantity);
      clearTimeout(timers.current.get(productId));
      pendingQuantities.current.set(productId, quantity);
      timers.current.set(
        productId,
        setTimeout(() => sendPending(productId), delayMs),
      );
    },
    [applyOptimistic, delayMs, sendPending],
  );

  const removeItem = useCallback(
    (productId: string) => {
      clearTimeout(timers.current.get(productId));
      timers.current.delete(productId);
      pendingQuantities.current.delete(productId);
      applyOptimistic(productId, 0);
      track(remove(productId)).catch(ignore);
    },
    [applyOptimistic, remove, track],
  );

  const flush = useCallback(async () => {
    for (const productId of [...timers.current.keys()]) sendPending(productId);
    const results = await Promise.allSettled([...inflight.current]);
    return results.every((result) => result.status === "fulfilled");
  }, [sendPending]);

  // Saiu da tela com clique esperando o debounce: manda mesmo assim.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const productId of [...pending.keys()]) sendPending(productId);
    };
  }, [sendPending]);

  return { setQuantity, removeItem, flush, error };
}
