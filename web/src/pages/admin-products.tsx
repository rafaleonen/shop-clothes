import { ImageOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import { useProductsPage } from "../requests/products";
import { useStockList } from "../requests/stock";
import { resolveProductImage } from "../shared/data/catalog";
import { useCursorPages, useDebouncedSearchParam } from "../shared/hooks";
import { formatPrice } from "../shared/lib/format";
import { cn } from "../shared/lib/tv";
import {
  Button,
  ButtonIcon,
  IconButton,
  Pagination,
  SearchInput,
  Tag,
} from "../shared/ui";

const PAGE_SIZE = 8;

const headCell =
  "px-0 py-3 text-left font-ui text-label font-semibold text-muted first:pl-6 last:pr-6";
const bodyCell = "py-3 first:pl-6 last:pr-6";

function stockLabel(onHand: number) {
  return onHand === 0 ? "Sem estoque" : `${onHand} un. em estoque`;
}

/** Produtos do catálogo (`GET /products`), com busca em `?search=`. */
export function AdminProductsPage() {
  const navigate = useNavigate();
  const { value, setValue, search } = useDebouncedSearchParam();

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Produtos</h1>
          <p className="font-ui text-caption text-muted">
            Produtos à venda, em ordem alfabética
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            placeholder="Buscar produto"
            aria-label="Buscar produto"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button size="sm" onClick={() => navigate("/admin/products/new")}>
            <ButtonIcon size="sm">
              <Plus />
            </ButtonIcon>
            Criar produto
          </Button>
        </div>
      </header>

      {/* Busca nova volta para a primeira página. */}
      <ProductsTable key={search} search={search} />
    </>
  );
}

function ProductsTable({ search }: { search: string }) {
  const navigate = useNavigate();
  const { cursor, pageNumber, hasPrevious, previous, next } = useCursorPages();
  const page = useProductsPage({
    pageSize: PAGE_SIZE,
    search: search || undefined,
    cursor,
  });
  const products = page.data?.items ?? [];
  // Saldo físico só dos produtos desta página, para a coluna "Valor".
  const stock = useStockList(products.map((product) => product.id));

  if (page.isPending) {
    return (
      <div
        aria-busy
        aria-label="Carregando produtos"
        className="flex flex-col gap-px overflow-hidden rounded-lg border border-border bg-surface"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-16 animate-pulse bg-white/2" />
        ))}
      </div>
    );
  }

  if (page.isError) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-lg border border-border bg-surface px-6 py-10">
        <p className="font-sans text-sm text-text-secondary">
          Não foi possível carregar os produtos.
        </p>
        <Button variant="secondary" size="sm" onClick={() => page.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const onHandByProduct = new Map(
    (stock.data ?? []).map((level) => [level.productId, level.onHand]),
  );
  const nextCursor = page.isPlaceholderData ? null : page.data.nextCursor;

  return (
    <>
      <div
        aria-busy={page.isPlaceholderData || undefined}
        className={cn(
          "overflow-x-auto rounded-lg border border-border bg-surface transition-opacity",
          page.isPlaceholderData && "opacity-60",
        )}
      >
        <table className="w-full min-w-200 border-collapse">
          <thead className="border-b border-border bg-white/2">
            <tr>
              <th scope="col" className={headCell}>
                Nome
              </th>
              <th scope="col" className={`${headCell} w-45`}>
                Categoria
              </th>
              <th scope="col" className={`${headCell} w-40`}>
                Preço
              </th>
              <th scope="col" className={`${headCell} w-50`}>
                Valor
              </th>
              <th scope="col" className={`${headCell} w-25 text-right`}>
                Ações
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const image = resolveProductImage(product);
              // A categoria vem no próprio item (LEFT JOIN da API).
              const categoryName = product.category?.name;
              const onHand = onHandByProduct.get(product.id);
              return (
                <tr
                  key={product.id}
                  className="border-b border-border last:border-b-0"
                >
                  <td className={bodyCell}>
                    <div className="flex items-center gap-3.5">
                      {image ? (
                        <img
                          src={image}
                          alt=""
                          loading="lazy"
                          className="size-10 shrink-0 rounded bg-bg object-cover"
                        />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded bg-bg text-muted">
                          <ImageOff aria-hidden className="size-4" />
                        </span>
                      )}
                      <span className="font-sans text-sm font-semibold text-fg">
                        {product.name}
                      </span>
                    </div>
                  </td>
                  <td className={bodyCell}>
                    {categoryName ? (
                      <Tag>{categoryName}</Tag>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td
                    className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                  >
                    {formatPrice(product.priceCents)}
                  </td>
                  <td className={bodyCell}>
                    {onHand === undefined ? (
                      <span
                        className="font-ui text-xs text-muted"
                        aria-busy={stock.isPending || undefined}
                      >
                        {stock.isError ? "Estoque indisponível" : "—"}
                      </span>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        <span className="font-display text-sm font-semibold text-fg">
                          {formatPrice(product.priceCents * onHand)}
                        </span>
                        <span className="font-ui text-xs text-muted">
                          {stockLabel(onHand)}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className={bodyCell}>
                    <div className="flex justify-end gap-2">
                      <IconButton
                        aria-label={`Editar ${product.name}`}
                        onClick={() => navigate(`/admin/products/${product.id}`)}
                      >
                        <Pencil aria-hidden />
                      </IconButton>
                      <IconButton
                        tone="danger"
                        aria-label={`Excluir ${product.name}`}
                        title="Em breve"
                      >
                        <Trash2 aria-hidden />
                      </IconButton>
                    </div>
                  </td>
                </tr>
              );
            })}
            {products.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  {search
                    ? `Nenhum produto encontrado para “${search}”.`
                    : "Nenhum produto cadastrado."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-4">
        <p className="font-ui text-caption text-muted">
          Página {pageNumber} · {products.length}{" "}
          {products.length === 1 ? "produto" : "produtos"}
        </p>
        <Pagination.Root>
          <Pagination.Previous disabled={!hasPrevious} onClick={previous} />
          <Pagination.Next
            disabled={!nextCursor}
            onClick={() => nextCursor && next(nextCursor)}
          />
        </Pagination.Root>
      </footer>
    </>
  );
}
