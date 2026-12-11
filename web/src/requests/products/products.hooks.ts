import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  createProduct,
  updateProduct,
  uploadImage,
  uploadProductImage,
} from "./products.api";
import { productsKeys } from "./products.keys";
import {
  productBySkuQueryOptions,
  productQueryOptions,
  productsInfiniteQueryOptions,
  productsPageQueryOptions,
} from "./products.queries";
import type { ProductsListParams, ProductsPageParams } from "./products.types";

export function useProducts(params: ProductsListParams = {}) {
  return useInfiniteQuery(productsInfiniteQueryOptions(params));
}

/** Uma página por vez, pelo `cursor` (ver `productsPageQueryOptions`). */
export function useProductsPage(params: ProductsPageParams = {}) {
  return useQuery(productsPageQueryOptions(params));
}

export function useProduct(id: string) {
  return useQuery(productQueryOptions(id));
}

/**
 * Vários produtos por id, um GET cada (a API não filtra por lista de ids). Divide o
 * cache com `useProduct`: quem já foi visto aparece na hora. Resultados na ordem dos ids.
 */
export function useProductsByIds(ids: string[]) {
  return useQueries({ queries: ids.map((id) => productQueryOptions(id)) });
}

export function useProductBySku(sku: string) {
  return useQuery(productBySkuQueryOptions(sku));
}

/**
 * Criar e alterar respondem o produto sem `inStock`, que o cache do catálogo tem:
 * em vez de gravar o detalhe pela metade, invalida tudo de `["products"]`.
 */
function invalidateProducts(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: productsKeys.all });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createProduct,
    onSuccess: () => invalidateProducts(queryClient),
  });
}

/** Altera nome, descrição, preço, categoria, imagem e/ou se está à venda. */
export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateProduct,
    onSuccess: () => invalidateProducts(queryClient),
  });
}

/** Upload antes do cadastro: não toca no cache (o produto ainda não existe). */
export function useUploadImage() {
  return useMutation({ mutationFn: uploadImage });
}

export function useUploadProductImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadProductImage,
    onSuccess: () => invalidateProducts(queryClient),
  });
}
