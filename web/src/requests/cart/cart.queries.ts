import { queryOptions } from "@tanstack/react-query";
import { getCart } from "./cart.api";
import { cartKeys } from "./cart.keys";

export function cartQueryOptions() {
  return queryOptions({
    queryKey: cartKeys.all,
    queryFn: ({ signal }) => getCart(signal),
  });
}
