import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addCartItem,
  clearCart,
  removeCartItem,
  updateCartItem,
} from "./cart.api";
import { cartKeys, EMPTY_CART } from "./cart.keys";
import { cartQueryOptions } from "./cart.queries";
import type { Cart } from "./cart.types";

export function useCart() {
  return useQuery(cartQueryOptions());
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
