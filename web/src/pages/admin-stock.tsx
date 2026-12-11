import { ImageOff, PackagePlus, SlidersHorizontal } from "lucide-react";
import { useNavigate } from "react-router";
import { useStockOverview } from "../requests/stock";
import { resolveProductImage } from "../shared/data/catalog";
import { useCursorPages, useDebouncedSearchParam } from "../shared/hooks";
import { cn } from "../shared/lib/tv";
import {
  Button,
  ButtonIcon,
  IconButton,
  Pagination,
  SearchInput,
  StockValue,
} from "../shared/ui";

const PAGE_SIZE = 8;

const headCell =
  "px-0 py-3 text-right font-ui text-label font-semibold text-muted first:pl-6 first:text-left last:pr-6";
const bodyCell = "py-3 text-right first:pl-6 first:text-left last:pr-6";
const quantity = "font-display text-[15px] font-semibold tabular-nums";

/** Saldos por produto (`GET /stock/overview` paginado), com busca em `?search=`. */
export function AdminStockPage() {
  const navigate = useNavigate();
  const { value, setValue, search } = useDebouncedSearchParam();

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Estoque</h1>
          <p className="font-ui text-caption text-muted">Saldos por produto</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            placeholder="Buscar SKU ou produto"
            aria-label="Buscar SKU ou produto"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button size="sm" onClick={() => navigate("/admin/stock/entry")}>
            <ButtonIcon size="sm">
              <PackagePlus />
            </ButtonIcon>
            Registrar entrada
          </Button>
        </div>
      </header>

      {/* Busca nova volta para a primeira página. */}
      <StockTable key={search} search={search} />
    </>
  );
}

function StockTable({ search }: { search: string }) {
  const navigate = useNavigate();
  const { cursor, pageNumber, hasPrevious, previous, next } = useCursorPages();
  const page = useStockOverview({
    pageSize: PAGE_SIZE,
    search: search || undefined,
    cursor,
  });

  if (page.isPending) {
    return (
      <div
        aria-busy
        aria-label="Carregando estoque"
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
          Não foi possível carregar o estoque.
        </p>
        <Button variant="secondary" size="sm" onClick={() => page.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const items = page.data.items;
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
        <table className="w-full min-w-225 border-collapse">
          <thead className="border-b border-border bg-white/2">
            <tr>
              <th scope="col" className={headCell}>
                SKU
              </th>
              <th scope="col" className={`${headCell} w-28`}>
                Disponível
              </th>
              <th scope="col" className={`${headCell} w-28`}>
                Reservado
              </th>
              <th scope="col" className={`${headCell} w-28`}>
                Físico
              </th>
              <th scope="col" className={`${headCell} w-28`}>
                A caminho
              </th>
              <th scope="col" className={`${headCell} w-32`}>
                Estoque mínimo
              </th>
              <th scope="col" className={`${headCell} w-24`}>
                Ações
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const { product } = item;
              const image = product ? resolveProductImage(product) : null;
              // Sem produto (o LEFT JOIN não achou): "—" na tela, o id só no rótulo do Ajustar.
              const label = product?.sku ?? item.productId;
              return (
                <tr
                  key={item.productId}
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
                      <div className="flex flex-col gap-0.75">
                        <span className="font-mono text-[13px] font-semibold text-fg">
                          {product?.sku ?? "—"}
                        </span>
                        <span className="font-ui text-xs text-muted">
                          {product?.name ?? "—"}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className={bodyCell}>
                    <StockValue>{item.available}</StockValue>
                  </td>
                  <td className={`${bodyCell} ${quantity} text-text-secondary`}>
                    {item.reserved}
                  </td>
                  <td className={`${bodyCell} ${quantity} text-fg`}>
                    {item.onHand}
                  </td>
                  {/* "A caminho" e "Estoque mínimo" ainda não existem na API. */}
                  <td className={`${bodyCell} ${quantity} text-muted`}>—</td>
                  <td className={`${bodyCell} ${quantity} text-muted`}>—</td>
                  <td className={bodyCell}>
                    <div className="flex justify-end">
                      <IconButton
                        aria-label={`Ajustar quantidade de ${label}`}
                        onClick={() => navigate(`/admin/stock/${item.productId}`)}
                      >
                        <SlidersHorizontal aria-hidden />
                      </IconButton>
                    </div>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  {search
                    ? `Nenhum SKU encontrado para “${search}”.`
                    : "Nenhum produto com estoque."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 font-ui text-caption text-muted">
          <p>
            Página {pageNumber} · {items.length} {items.length === 1 ? "SKU" : "SKUs"}
          </p>
          <p className="flex items-center gap-1.5">
            <SlidersHorizontal aria-hidden className="size-3.5 shrink-0" />
            Ajustar quantidade
          </p>
        </div>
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
