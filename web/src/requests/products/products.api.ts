import { apiRequest } from "../../shared/api";
import type {
  CatalogProduct,
  CreateProductInput,
  Product,
  ProductsListParams,
  ProductsPage,
  UpdateProductInput,
  UploadedImage,
} from "./products.types";

// Leitura pública: sem token.

/** Só os ativos, por nome, paginados por cursor. */
export function listProducts(
  params: ProductsListParams & { cursor?: string },
  signal?: AbortSignal,
) {
  return apiRequest<ProductsPage>("/products", { query: params, signal });
}

/** Devolve também produtos inativos. */
export function getProductById(id: string, signal?: AbortSignal) {
  return apiRequest<CatalogProduct>(`/products/${encodeURIComponent(id)}`, {
    signal,
  });
}

/** O SKU não diferencia maiúsculas. */
export function getProductBySku(sku: string, signal?: AbortSignal) {
  return apiRequest<CatalogProduct>(
    `/products/sku/${encodeURIComponent(sku)}`,
    { signal },
  );
}

// Escrita: painel (token `admin`).

/** Responde 201. SKU repetido dá 409; categoria inexistente, 404. */
export function createProduct(input: CreateProductInput) {
  return apiRequest<Product>("/products", {
    method: "POST",
    body: input,
    audience: "admin",
  });
}

export function updateProduct({
  id,
  input,
}: {
  id: string;
  input: UpdateProductInput;
}) {
  return apiRequest<Product>(`/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: input,
    audience: "admin",
  });
}

function imageForm(file: File) {
  const form = new FormData();
  form.append("file", file);
  return form;
}

/**
 * Envia a imagem antes do cadastro (webp, png ou jpeg, até 5 MiB; acima disso, 422).
 * Responde 201 com `{ key, url }`.
 */
export function uploadImage(file: File) {
  return apiRequest<UploadedImage>("/product/images", {
    method: "POST",
    body: imageForm(file),
    audience: "admin",
  });
}

/** Troca a imagem de um produto que já existe e devolve o produto atualizado. */
export function uploadProductImage({ id, file }: { id: string; file: File }) {
  return apiRequest<Product>(`/products/${encodeURIComponent(id)}/image`, {
    method: "POST",
    body: imageForm(file),
    audience: "admin",
  });
}
