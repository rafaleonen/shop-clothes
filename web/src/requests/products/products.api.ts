import { apiRequest } from "../../shared/api";
import type {
  CatalogProduct,
  CreateProductInput,
  Product,
  ProductsPageParams,
  ProductsPage,
  UpdateProductInput,
  UploadedImage,
} from "./products.types";

// Leitura pública: sem token (menos as quantidades de `loadStock`, só do painel).

/**
 * Só os ativos, por nome, paginados por cursor, sempre com `inStock`. Com `loadStock: "true"`
 * vêm também as quantidades (`stock`): a API exige o token do painel, então a requisição vai
 * com a audience `admin` (e renova a sessão num 401).
 */
export function listProducts(
  params: ProductsPageParams,
  signal?: AbortSignal,
) {
  return apiRequest<ProductsPage>("/products", {
    query: params,
    signal,
    ...(params.loadStock === "true" && { audience: "admin" as const }),
  });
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
