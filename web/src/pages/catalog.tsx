import { ImageOff } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { useCategories } from "../requests/categories";
import { useProducts } from "../requests/products";
import { resolveProductImage } from "../shared/data/catalog";
import { formatPrice } from "../shared/lib/format";
import { Button, FilterChip, ProductCard } from "../shared/ui";

const PAGE_SIZE = 12;
const SKELETON_CARDS = 8;

/** Catálogo da API, filtrável por categoria raiz (`?category=<id>`). */
export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryId = searchParams.get("category") ?? undefined;

  const categories = useCategories();
  // O `inStock` vem sempre (público); `loadStock` (quantidades) é só do painel e daria 401 aqui.
  const products = useProducts({ categoryId, pageSize: PAGE_SIZE });

  const filters = [
    { id: undefined, name: "Todos" },
    ...(categories.data ?? []).filter((category) => category.parentId === null),
  ];
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-10 px-20 py-25">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <p className="font-ui text-eyebrow text-accent uppercase">Catálogo</p>
          <h1 className="font-display text-h1 text-fg">
            Mais vendidos da semana
          </h1>
        </div>

        <div role="group" aria-label="Filtrar por categoria" className="flex gap-2">
          {filters.map(({ id, name }) => (
            <FilterChip
              key={id ?? "todos"}
              active={categoryId === id}
              onClick={() => setSearchParams(id ? { category: id } : {})}
            >
              {name}
            </FilterChip>
          ))}
        </div>
      </header>

      {products.isError ? (
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          <p className="font-sans text-body text-text-secondary">
            Não foi possível carregar os produtos.
          </p>
          <Button variant="secondary" size="sm" onClick={() => products.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : products.isPending ? (
        <ul
          aria-busy
          aria-label="Carregando produtos"
          className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <li key={index} className="flex flex-col gap-4">
              <div className="h-90 animate-pulse rounded-lg bg-surface" />
              <div className="h-5 w-2/3 animate-pulse rounded bg-surface" />
            </li>
          ))}
        </ul>
      ) : items.length === 0 ? (
        <p className="py-20 text-center font-sans text-body text-muted">
          Nenhum produto nesta categoria.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((product) => {
            const image = resolveProductImage(product);
            // A categoria vem no próprio item (LEFT JOIN da API).
            const categoryName = product.category?.name;
            return (
              <li key={product.id}>
                <Link
                  to={`/products/${product.id}`}
                  className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <ProductCard.Root size="lg">
                    <ProductCard.Media>
                      {image ? (
                        <ProductCard.Image src={image} alt={product.name} />
                      ) : (
                        <div className="flex size-full items-center justify-center text-muted">
                          <ImageOff aria-hidden className="size-8" />
                        </div>
                      )}
                      {categoryName && (
                        <ProductCard.Tag>{categoryName}</ProductCard.Tag>
                      )}
                    </ProductCard.Media>
                    <ProductCard.Info>
                      <ProductCard.Details>
                        <ProductCard.Name>{product.name}</ProductCard.Name>
                        <ProductCard.Meta>
                          {product.inStock ? "Em estoque" : "Esgotado"}
                        </ProductCard.Meta>
                      </ProductCard.Details>
                      <ProductCard.Price>
                        {formatPrice(product.priceCents)}
                      </ProductCard.Price>
                    </ProductCard.Info>
                  </ProductCard.Root>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {products.hasNextPage && (
        <Button
          variant="secondary"
          size="sm"
          className="self-center"
          disabled={products.isFetchingNextPage}
          onClick={() => products.fetchNextPage()}
        >
          {products.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
        </Button>
      )}
    </section>
  );
}
