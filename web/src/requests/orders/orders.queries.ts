import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import {
  getMyOrder,
  getMyOrderHistory,
  getOrder,
  getOrderHistory,
  listMyOrders,
  listOrders,
} from "./orders.api";
import { ordersKeys } from "./orders.keys";
import type {
  MyOrdersListParams,
  OrdersListParams,
  OrdersPageParams,
} from "./orders.types";

// Loja.

export function myOrdersInfiniteQueryOptions(params: MyOrdersListParams = {}) {
  return infiniteQueryOptions({
    queryKey: ordersKeys.myList(params),
    queryFn: ({ pageParam, signal }) =>
      listMyOrders({ ...params, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function myOrderQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.myDetail(id),
    queryFn: ({ signal }) => getMyOrder(id, signal),
    enabled: id !== "",
  });
}

export function myOrderHistoryQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.myHistory(id),
    queryFn: ({ signal }) => getMyOrderHistory(id, signal),
    enabled: id !== "",
  });
}

// Painel.

export function ordersInfiniteQueryOptions(params: OrdersListParams = {}) {
  return infiniteQueryOptions({
    queryKey: ordersKeys.list(params),
    queryFn: ({ pageParam, signal }) =>
      listOrders({ ...params, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

/**
 * Uma página da listagem do painel (anterior/próxima). Enquanto a próxima carrega,
 * mantém a anterior na tela (`isPlaceholderData`).
 */
export function ordersPageQueryOptions(params: OrdersPageParams = {}) {
  return queryOptions({
    queryKey: ordersKeys.page(params),
    queryFn: ({ signal }) => listOrders(params, signal),
    placeholderData: keepPreviousData,
  });
}

export function orderQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.detail(id),
    queryFn: ({ signal }) => getOrder(id, signal),
    enabled: id !== "",
  });
}

export function orderHistoryQueryOptions(id: string) {
  return queryOptions({
    queryKey: ordersKeys.history(id),
    queryFn: ({ signal }) => getOrderHistory(id, signal),
    enabled: id !== "",
  });
}
