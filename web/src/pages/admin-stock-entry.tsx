import { PackagePlus, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import type { ProductListItem } from "../requests/products";
import { useRestockStockBatch } from "../requests/stock";
import { resolveProductImage } from "../shared/data/catalog";
import {
  Breadcrumb,
  Button,
  ButtonIcon,
  Combobox,
  Field,
  IconButton,
  Input,
  QuantityStepper,
  SearchResultItem,
  Select,
  StockValue,
} from "../shared/ui";

import {
  batchErrorMessage,
  batchItems,
  entryReasons,
  STOCK_PATH,
  useProductSearch,
  type BatchLine,
} from "./admin-stock-entry.logic";

const headCell =
  "px-0 py-3 font-ui text-label font-semibold text-muted first:pl-6 first:text-left last:pr-6";
const bodyCell = "py-3 first:pl-6 last:pr-6";

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Data de hoje no formato do `<input type="date">` (fuso local). */
function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function ProductSearch({
  addedIds,
  onAdd,
}: {
  addedIds: Set<string>;
  onAdd: (product: ProductListItem) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const { term, results } = useProductSearch(query);

  const typed = query.trim();
  // Enquanto o debounce não aplicou o texto (ou a busca não voltou), mostra "Buscando…".
  const searching = typed !== term || results.isFetching;
  const items = results.data?.items ?? [];

  return (
    <Field.Root>
      <Field.Label>Adicionar produto</Field.Label>
      <Combobox.Root open={open && typed.length > 0} onOpenChange={setOpen}>
        <Combobox.Input
          placeholder="Buscar pelo nome do produto ou da categoria"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setOpen(true)}
          containerClassName="h-12"
          className="text-[15px]"
        />
        <Combobox.Content>
          <Combobox.Label aria-live="polite">
            {searching
              ? "Buscando…"
              : results.isError
                ? "Não foi possível buscar os produtos."
                : `${plural(items.length, "resultado", "resultados")} para “${term}”`}
          </Combobox.Label>
          {searching || results.isError ? null : items.length > 0 ? (
            <Combobox.List aria-label="Produtos encontrados">
              {items.map((product) => {
                const added = addedIds.has(product.id);
                // Sem registro de estoque a entrada em lote daria 404: não entra no lote.
                const noStock = !product.stock;
                return (
                  <Combobox.Option
                    key={product.id}
                    disabled={added || noStock}
                    onSelect={() => onAdd(product)}
                  >
                    <SearchResultItem.Root added={added}>
                      <SearchResultItem.Thumb src={resolveProductImage(product)} />
                      <SearchResultItem.Text>
                        <SearchResultItem.Name>{product.name}</SearchResultItem.Name>
                        <SearchResultItem.Meta>
                          {product.sku} ·{" "}
                          {product.stock
                            ? plural(product.stock.available, "disponível", "disponíveis")
                            : "sem registro de estoque"}
                        </SearchResultItem.Meta>
                      </SearchResultItem.Text>
                      {noStock && !added ? null : <SearchResultItem.Action />}
                    </SearchResultItem.Root>
                  </Combobox.Option>
                );
              })}
            </Combobox.List>
          ) : (
            <Combobox.Empty>Nenhum produto encontrado.</Combobox.Empty>
          )}
        </Combobox.Content>
      </Combobox.Root>
    </Field.Root>
  );
}

/** Entrada de vários produtos de uma vez (`/admin/stock/entry`). */
export function AdminStockEntryPage() {
  const navigate = useNavigate();
  const stockLink = useRouterLink(STOCK_PATH);
  const [lines, setLines] = useState<BatchLine[]>([]);
  const save = useRestockStockBatch();

  const addedIds = new Set(lines.map((line) => line.product.id));
  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);
  const items = batchItems(lines);
  const canSave = items.length > 0 && !save.isPending;

  function addItem(product: ProductListItem) {
    setLines((current) =>
      current.some((line) => line.product.id === product.id)
        ? current
        : [...current, { product, quantity: 1 }],
    );
  }

  function setQuantity(id: string, quantity: number) {
    setLines((current) =>
      current.map((line) => (line.product.id === id ? { ...line, quantity } : line)),
    );
  }

  function removeItem(id: string) {
    setLines((current) => current.filter((line) => line.product.id !== id));
  }

  async function submit() {
    if (!canSave) return;
    try {
      await save.mutateAsync({ items });
      navigate(STOCK_PATH);
    } catch {
      // A mensagem vem de `save.error`.
    }
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Breadcrumb.Root>
            <Breadcrumb.Item>
              <Breadcrumb.Link href={stockLink.href} onClick={stockLink.onClick}>
                Estoque
              </Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator />
            <Breadcrumb.Item>
              <Breadcrumb.Page>Entrada em lote</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.Root>
          <h1 className="font-display text-h2 text-fg">Registrar entrada em lote</h1>
        </div>
        <div className="flex items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => navigate(STOCK_PATH)}>
            Cancelar
          </Button>
          <Button size="sm" disabled={!canSave} onClick={submit}>
            <ButtonIcon size="sm">
              <PackagePlus />
            </ButtonIcon>
            {save.isPending ? "Registrando…" : "Registrar entrada"}
            {items.length > 0 && ` · ${plural(items.length, "item", "itens")}`}
          </Button>
        </div>
      </header>

      {save.error ? (
        <p
          role="alert"
          className="rounded border border-danger/40 bg-danger/8 px-4 py-3 font-ui text-caption text-falhou"
        >
          {batchErrorMessage(save.error)}
        </p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        <Field.Root>
          <Field.Label>Motivo</Field.Label>
          <Select.Root name="reason" defaultValue={entryReasons[0]}>
            <Select.Trigger variant="field">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {entryReasons.map((reason) => (
                <Select.Item key={reason} value={reason}>
                  {reason}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </Field.Root>

        <Field.Root>
          <Field.Label>Nota fiscal</Field.Label>
          <Input.Root>
            <Input.Control name="invoice" inputMode="numeric" placeholder="Ex.: 48213" />
          </Input.Root>
        </Field.Root>

        <Field.Root>
          <Field.Label>Data de entrada</Field.Label>
          <Input.Root>
            <Input.Control name="receivedAt" type="date" defaultValue={todayInput()} />
          </Input.Root>
        </Field.Root>
      </div>

      <ProductSearch addedIds={addedIds} onAdd={addItem} />

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full min-w-200 border-collapse">
          <thead className="border-b border-border bg-white/2">
            <tr>
              <th scope="col" className={headCell}>
                Produto
              </th>
              <th scope="col" className={`${headCell} w-30 text-right`}>
                Disponível
              </th>
              <th scope="col" className={`${headCell} w-50 text-center`}>
                Quantidade
              </th>
              <th scope="col" className={`${headCell} w-35 text-right`}>
                Novo disponível
              </th>
              <th scope="col" className={`${headCell} w-20`}>
                <span className="sr-only">Remover</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ product, quantity }) => {
              const available = product.stock?.available ?? 0;
              return (
              <tr key={product.id} className="border-b border-border">
                <td className={bodyCell}>
                  <div className="flex items-center gap-3.5">
                    <img
                      src={resolveProductImage(product)}
                      alt=""
                      loading="lazy"
                      className="size-10 shrink-0 rounded bg-bg object-cover"
                    />
                    <div className="flex flex-col gap-0.75">
                      <span className="font-sans text-sm font-semibold text-fg">
                        {product.name}
                      </span>
                      <span className="font-mono text-xs text-muted">{product.sku}</span>
                    </div>
                  </div>
                </td>
                <td
                  className={`${bodyCell} text-right font-display text-[15px] font-semibold text-text-secondary tabular-nums`}
                >
                  {available}
                </td>
                <td className={bodyCell}>
                  <QuantityStepper.Root
                    variant="input"
                    value={quantity}
                    onValueChange={(value) => setQuantity(product.id, value)}
                    min={0}
                    max={9999}
                    aria-label={`Quantidade de ${product.name}`}
                    className="flex justify-center"
                  >
                    <QuantityStepper.Decrement />
                    <QuantityStepper.Input aria-label={`Quantidade de ${product.name}`} />
                    <QuantityStepper.Increment />
                  </QuantityStepper.Root>
                </td>
                <td className={bodyCell}>
                  <div className="flex items-center justify-end gap-1.5">
                    <StockValue tone="positive" size="sm">
                      +{quantity}
                    </StockValue>
                    <StockValue>{available + quantity}</StockValue>
                  </div>
                </td>
                <td className={`${bodyCell} text-right`}>
                  <IconButton
                    tone="danger"
                    aria-label={`Remover ${product.name} do lote`}
                    onClick={() => removeItem(product.id)}
                  >
                    <X aria-hidden />
                  </IconButton>
                </td>
              </tr>
              );
            })}
            {lines.length === 0 && (
              <tr className="border-b border-border">
                <td colSpan={5} className="px-6 py-10 text-center font-sans text-sm text-muted">
                  Nenhum produto no lote. Busque pelo nome ou SKU para adicionar.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-white/2">
            <tr>
              <td colSpan={5} className="px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="font-ui text-caption text-muted">
                    {plural(lines.length, "produto no lote", "produtos no lote")}
                  </p>
                  <p className="flex items-center gap-2 font-ui text-caption text-muted">
                    Total de entrada
                    <span className="font-display text-title font-bold text-fg tabular-nums">
                      {plural(totalUnits, "unidade", "unidades")}
                    </span>
                  </p>
                </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
