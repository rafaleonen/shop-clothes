import type {
  MyOrdersListParams,
  OrdersListParams,
  OrdersPageParams,
} from "./orders.types";

/**
 * Chaves de cache dos pedidos. A loja (`mine`) e o painel (`admin`) ficam separados:
 * são rotas e tokens diferentes, mesmo quando o pedido é o mesmo.
 */
export const ordersKeys = {
  all: ["orders"] as const,

  mine: () => [...ordersKeys.all, "me"] as const,
  myLists: () => [...ordersKeys.mine(), "list"] as const,
  myList: (params: MyOrdersListParams) =>
    [...ordersKeys.myLists(), params] as const,
  myDetail: (id: string) => [...ordersKeys.mine(), "detail", id] as const,
  myHistory: (id: string) => [...ordersKeys.mine(), "history", id] as const,

  admin: () => [...ordersKeys.all, "admin"] as const,
  lists: () => [...ordersKeys.admin(), "list"] as const,
  list: (params: OrdersListParams) => [...ordersKeys.lists(), params] as const,
  /** Uma página avulsa (anterior/próxima); fica sob `lists()` para invalidar junto. */
  page: (params: OrdersPageParams) =>
    [...ordersKeys.lists(), "page", params] as const,
  detail: (id: string) => [...ordersKeys.admin(), "detail", id] as const,
  history: (id: string) => [...ordersKeys.admin(), "history", id] as const,
};
