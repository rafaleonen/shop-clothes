import { PackagePlus, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { stockItems } from "../shared/data/admin-stock";
import { getProductImage } from "../shared/data/catalog";
import { normalizeSearch } from "../shared/lib/text";
import {
  Button,
  ButtonIcon,
  IconButton,
  Pagination,
  SearchInput,
  StockValue,
} from "../shared/ui";

const PAGE_SIZE = 8;
const lowCount = stockItems.filter((item) => item.low).length;

const headCell =
  "px-0 py-3 text-right font-ui text-label font-semibold text-muted first:pl-6 first:text-left last:pr-6";
const bodyCell = "py-3 text-right first:pl-6 first:text-left last:pr-6";
const quantity = "font-display text-[15px] font-semibold tabular-nums";

function LegendItem({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0">
      {icon}
      {children}
    </li>
  );
}

export function AdminStockPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const term = normalizeSearch(query.trim());
  const filtered = term
    ? stockItems.filter(
        (item) =>
          normalizeSearch(item.sku).includes(term) ||
          normalizeSearch(item.product.name).includes(term),
      )
    : stockItems;

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visibleItems = filtered.slice(start, start + PAGE_SIZE);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Estoque</h1>
          <p className="font-ui text-caption text-muted">
            {stockItems.length} SKUs · {lowCount} abaixo do mínimo · Dados
            ilustrativos
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            placeholder="Buscar SKU ou produto"
            aria-label="Buscar SKU ou produto"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
          <Button size="sm" onClick={() => navigate("/admin/stock/entry")}>
            <ButtonIcon size="sm">
              <PackagePlus />
            </ButtonIcon>
            Registrar entrada
          </Button>
        </div>
      </header>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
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
            {visibleItems.map((item) => (
              <tr
                key={item.sku}
                className="border-b border-border last:border-b-0"
              >
                <td className={bodyCell}>
                  <div className="flex items-center gap-3.5">
                    <img
                      src={getProductImage(item.product.image)}
                      alt=""
                      loading="lazy"
                      className="size-10 shrink-0 rounded bg-bg object-cover"
                    />
                    <div className="flex flex-col gap-0.75">
                      <span className="font-mono text-[13px] font-semibold text-fg">
                        {item.sku}
                      </span>
                      <span className="font-ui text-xs text-muted">
                        {item.product.name}
                      </span>
                    </div>
                  </div>
                </td>
                <td className={bodyCell}>
                  <StockValue tone={item.low ? "low" : "neutral"}>
                    {item.available}
                  </StockValue>
                </td>
                <td className={`${bodyCell} ${quantity} text-text-secondary`}>
                  {item.reserved}
                </td>
                <td className={`${bodyCell} ${quantity} text-fg`}>
                  {item.onHand}
                </td>
                <td className={bodyCell}>
                  {item.incoming > 0 ? (
                    <StockValue tone="incoming">+{item.incoming}</StockValue>
                  ) : (
                    <span className={`${quantity} text-text-secondary`}>0</span>
                  )}
                </td>
                <td className={`${bodyCell} ${quantity} text-text-secondary`}>
                  {item.minimum}
                </td>
                <td className={bodyCell}>
                  <div className="flex justify-end gap-2">
                    <IconButton
                      aria-label={`Ajustar quantidade de ${item.sku}`}
                      onClick={() => navigate(`/admin/stock/${item.product.id}`)}
                    >
                      <SlidersHorizontal aria-hidden />
                    </IconButton>
                    <IconButton
                      tone="accent"
                      aria-label={`Registrar entrada de ${item.sku}`}
                      title="Em breve"
                    >
                      <PackagePlus aria-hidden />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
            {visibleItems.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  Nenhum SKU encontrado para “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 font-ui text-caption text-muted">
          <p>
            Mostrando {filtered.length === 0 ? 0 : start + 1}–
            {start + visibleItems.length} de {filtered.length} SKUs
          </p>
          <ul aria-label="Legenda" className="flex flex-wrap items-center gap-4">
            <LegendItem icon={<SlidersHorizontal aria-hidden />}>
              Ajustar quantidade
            </LegendItem>
            <LegendItem icon={<PackagePlus aria-hidden />}>
              Registrar entrada
            </LegendItem>
            <LegendItem
              icon={<TriangleAlert aria-hidden className="text-falhou" />}
            >
              Abaixo do mínimo
            </LegendItem>
          </ul>
        </div>
        <Pagination.Root>
          <Pagination.Previous
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          />
          <Pagination.Next
            disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}
          />
        </Pagination.Root>
      </footer>
    </>
  );
}
