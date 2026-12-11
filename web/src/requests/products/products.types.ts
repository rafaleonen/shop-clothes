import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

/** Produto do catálogo (leitura pública): traz `inStock` (à venda e com disponível > 0). */
export type CatalogProduct = ApiResponse<"/products/{id}", "get">;
/** Produto como o painel recebe ao criar ou alterar: sem `inStock`. */
export type Product = ApiResponse<"/products/{id}", "patch">;

export type ProductsPage = ApiResponse<"/products", "get">;
/** Filtros do catálogo; o `cursor` é controlado pela query infinita. */
export type ProductsListParams = Omit<ApiQuery<"/products", "get">, "cursor">;

/** `priceCents` inteiro; `imageUrl` opcional (de `uploadImage`). Nasce com estoque zerado. */
export type CreateProductInput = ApiBody<"/products", "post">;
/** Campos opcionais; `active: false` tira de venda (não há delete); `imageUrl: null` remove. */
export type UpdateProductInput = ApiBody<"/products/{id}", "patch">;

/** Imagem enviada antes do cadastro: `url` vai no `imageUrl` do `createProduct`. */
export type UploadedImage = ApiResponse<"/product/images", "post", 201>;
