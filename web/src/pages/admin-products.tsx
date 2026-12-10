import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { adminProducts } from "../shared/data/admin-products";
import { categoryLabels, getProductImage } from "../shared/data/catalog";
import { formatPrice } from "../shared/lib/format";
import { normalizeSearch } from "../shared/lib/text";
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

function stockLabel(stock: number) {
  return stock === 0 ? "Sem estoque" : `${stock} un. em estoque`;
}

export function AdminProductsPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const term = normalizeSearch(query.trim());
  const filtered = term
    ? adminProducts.filter(
        (product) =>
          normalizeSearch(product.name).includes(term) ||
          normalizeSearch(categoryLabels[product.category]).includes(term),
      )
    : adminProducts;

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visibleProducts = filtered.slice(start, start + PAGE_SIZE);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Produtos</h1>
          <p className="font-ui text-caption text-muted">
            {adminProducts.length} produtos · Dados ilustrativos
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            placeholder="Buscar produto"
            aria-label="Buscar produto"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
          <Button size="sm" onClick={() => navigate("/admin/products/new")}>
            <ButtonIcon size="sm">
              <Plus />
            </ButtonIcon>
            Criar produto
          </Button>
        </div>
      </header>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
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
            {visibleProducts.map((product) => (
              <tr
                key={product.id}
                className="border-b border-border last:border-b-0"
              >
                <td className={bodyCell}>
                  <div className="flex items-center gap-3.5">
                    <img
                      src={getProductImage(product.image)}
                      alt=""
                      loading="lazy"
                      className="size-10 shrink-0 rounded bg-bg object-cover"
                    />
                    <span className="font-sans text-sm font-semibold text-fg">
                      {product.name}
                    </span>
                  </div>
                </td>
                <td className={bodyCell}>
                  <Tag>{categoryLabels[product.category]}</Tag>
                </td>
                <td
                  className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                >
                  {formatPrice(product.price)}
                </td>
                <td className={bodyCell}>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-display text-sm font-semibold text-fg">
                      {formatPrice(product.price * product.stock)}
                    </span>
                    <span className="font-ui text-xs text-muted">
                      {stockLabel(product.stock)}
                    </span>
                  </div>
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
            ))}
            {visibleProducts.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  Nenhum produto encontrado para “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-4">
        <p className="font-ui text-caption text-muted">
          Mostrando {filtered.length === 0 ? 0 : start + 1}–
          {start + visibleProducts.length} de {filtered.length}
        </p>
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
