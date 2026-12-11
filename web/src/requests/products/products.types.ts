import type { ApiBody, ApiQuery, ApiResponse } from "../../shared/api";

/** Produto do catálogo (leitura pública): traz `inStock` (à venda e com disponível > 0). */
export type CatalogProduct = ApiResponse<"/products/{id}", "get">;
/** Produto como o painel recebe ao criar ou alterar: sem `inStock`. */
export type Product = ApiResponse<"/products/{id}", "patch">;

export type ProductsPage = ApiResponse<"/products", "get">;
/**
 * Item da listagem: o produto do catálogo (sempre com `inStock`, público) mais a `category`
 * (LEFT JOIN; `null` se sumir). Com `loadStock: "true"` (só o painel: token admin) vem também
 * `stock`, com as quantidades.
 */
export type ProductListItem = ProductsPage["items"][number];
/** Saldo do item com `loadStock`; `null` = produto sem registro de estoque. */
export type ProductStockSummary = NonNullable<ProductListItem["stock"]>;
export type ProductCategory = NonNullable<ProductListItem["category"]>;
/**
 * Filtros do catálogo; o `cursor` é controlado pela query infinita. `search`: busca textual
 * no nome do produto ou da categoria (não no SKU).
 */
export type ProductsListParams = Omit<ApiQuery<"/products", "get">, "cursor">;

/** Uma página da listagem: os filtros mais o `cursor` (ausente = primeira). */
export type ProductsPageParams = ProductsListParams & { cursor?: string };

/** `priceCents` inteiro; `imageUrl` opcional (de `uploadImage`). Nasce com estoque zerado. */
export type CreateProductInput = ApiBody<"/products", "post">;
/** Campos opcionais; `active: false` tira de venda (não há delete); `imageUrl: null` remove. */
export type UpdateProductInput = ApiBody<"/products/{id}", "patch">;

/** Imagem enviada antes do cadastro: `url` vai no `imageUrl` do `createProduct`. */
export type UploadedImage = ApiResponse<"/product/images", "post", 201>;
