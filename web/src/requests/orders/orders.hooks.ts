import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cartKeys, EMPTY_CART } from "../cart";
import { productsKeys } from "../products";
import { placeOrder } from "./orders.api";
import { ordersKeys } from "./orders.keys";
import {
  myOrderHistoryQueryOptions,
  myOrderQueryOptions,
  myOrdersInfiniteQueryOptions,
  orderHistoryQueryOptions,
  orderQueryOptions,
  ordersInfiniteQueryOptions,
} from "./orders.queries";
import type { MyOrdersListParams, OrdersListParams } from "./orders.types";

// Loja.

export function useMyOrders(params: MyOrdersListParams = {}) {
  return useInfiniteQuery(myOrdersInfiniteQueryOptions(params));
}

export function useMyOrder(id: string) {
  return useQuery(myOrderQueryOptions(id));
}

export function useMyOrderHistory(id: string) {
  return useQuery(myOrderHistoryQueryOptions(id));
}

/**
 * Checkout. Sucesso: grava o pedido, esvazia o carrinho no cache (a API já apagou o
 * dela), invalida "meus pedidos" e o catálogo (a reserva pode zerar o `inStock`).
 */
export function usePlaceOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: placeOrder,
    onSuccess: async (order) => {
      queryClient.setQueryData(ordersKeys.myDetail(order.id), order);
      queryClient.setQueryData(cartKeys.all, EMPTY_CART);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ordersKeys.myLists() }),
        queryClient.invalidateQueries({ queryKey: productsKeys.all }),
      ]);
    },
  });
}

// Painel.

export function useOrders(params: OrdersListParams = {}) {
  return useInfiniteQuery(ordersInfiniteQueryOptions(params));
}

export function useOrder(id: string) {
  return useQuery(orderQueryOptions(id));
}

export function useOrderHistory(id: string) {
  return useQuery(orderHistoryQueryOptions(id));
}
