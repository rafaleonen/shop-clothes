import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cartKeys, EMPTY_CART } from "../cart";
import { productsKeys } from "../products";
import { placeOrder, shipOrder } from "./orders.api";
import { ordersKeys } from "./orders.keys";
import {
  myOrderHistoryQueryOptions,
  myOrderQueryOptions,
  myOrdersInfiniteQueryOptions,
  orderHistoryQueryOptions,
  orderQueryOptions,
  ordersInfiniteQueryOptions,
  ordersPageQueryOptions,
} from "./orders.queries";
import type {
  MyOrdersListParams,
  OrderListItem,
  OrdersListParams,
  OrdersPage,
  OrdersPageParams,
} from "./orders.types";

// Loja.

type MyOrdersOptions = {
  /** `false` enquanto não há ninguém logado na loja (a rota exige o token). */
  enabled?: boolean;
  /**
   * Intervalo (ms) para buscar de novo, decidido a cada resposta a partir dos pedidos
   * já carregados; `false` para. Recarrega todas as páginas já abertas e pausa com a
   * aba em segundo plano.
   */
  refetchInterval?: (orders: OrderListItem[]) => number | false;
};

export function useMyOrders(
  params: MyOrdersListParams = {},
  { enabled = true, refetchInterval }: MyOrdersOptions = {},
) {
  return useInfiniteQuery({
    ...myOrdersInfiniteQueryOptions(params),
    enabled,
    refetchInterval: refetchInterval
      ? (query) => {
          // O spread das options perde o tipo do `data` no callback.
          const data = query.state.data as InfiniteData<OrdersPage> | undefined;
          return refetchInterval(
            data?.pages.flatMap((page) => page.items) ?? [],
          );
        }
      : undefined,
  });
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

/** Uma página por vez, pelo `cursor` (ver `ordersPageQueryOptions`). */
export function useOrdersPage(params: OrdersPageParams = {}) {
  return useQuery(ordersPageQueryOptions(params));
}

export function useOrder(id: string) {
  return useQuery(orderQueryOptions(id));
}

export function useOrderHistory(id: string) {
  return useQuery(orderHistoryQueryOptions(id));
}

/**
 * Envio pelo painel. Sucesso: grava o detalhe e invalida as listas e a linha do tempo do
 * pedido. Erro também invalida as listas: um 409 costuma ser status desatualizado na tela.
 */
export function useShipOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: shipOrder,
    onSuccess: async (order) => {
      queryClient.setQueryData(ordersKeys.detail(order.id), order);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ordersKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: ordersKeys.history(order.id) }),
      ]);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ordersKeys.lists() }),
  });
}
