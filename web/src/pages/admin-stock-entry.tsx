import { PackagePlus, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import { movementReasons, stockItems, type StockItem } from "../shared/data/admin-stock";
import { getProductImage } from "../shared/data/catalog";
import { normalizeSearch } from "../shared/lib/text";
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

const STOCK_PATH = "/admin/stock";
const MAX_RESULTS = 6;
const entryReasons = movementReasons.entrada;

const headCell =
  "px-0 py-3 font-ui text-label font-semibold text-muted first:pl-6 first:text-left last:pr-6";
const bodyCell = "py-3 first:pl-6 last:pr-6";

type BatchLine = { item: StockItem; quantity: number };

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
  onAdd: (item: StockItem) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const term = normalizeSearch(query.trim());
  const results = term
    ? stockItems
        .filter(
          (item) =>
            normalizeSearch(item.product.name).includes(term) ||
            normalizeSearch(item.sku).includes(term),
        )
        .slice(0, MAX_RESULTS)
    : [];

  return (
    <Field.Root>
      <Field.Label>Adicionar produto</Field.Label>
      <Combobox.Root open={open && term.length > 0} onOpenChange={setOpen}>
        <Combobox.Input
          placeholder="Buscar por nome do produto ou SKU"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setOpen(true)}
          containerClassName="h-12"
          className="text-[15px]"
        />
        <Combobox.Content>
          <Combobox.Label aria-live="polite">
            {plural(results.length, "resultado", "resultados")} para “{query.trim()}”
          </Combobox.Label>
          {results.length > 0 ? (
            <Combobox.List aria-label="Produtos encontrados">
              {results.map((item) => {
                const added = addedIds.has(item.product.id);
                return (
                  <Combobox.Option
                    key={item.product.id}
                    disabled={added}
                    onSelect={() => onAdd(item)}
                  >
                    <SearchResultItem.Root added={added}>
                      <SearchResultItem.Thumb src={getProductImage(item.product.image)} />
                      <SearchResultItem.Text>
                        <SearchResultItem.Name>{item.product.name}</SearchResultItem.Name>
                        <SearchResultItem.Meta>
                          {item.sku} · {plural(item.available, "disponível", "disponíveis")}
                        </SearchResultItem.Meta>
                      </SearchResultItem.Text>
                      <SearchResultItem.Action />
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

  const addedIds = new Set(lines.map((line) => line.item.product.id));
  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);

  function addItem(item: StockItem) {
    setLines((current) =>
      current.some((line) => line.item.product.id === item.product.id)
        ? current
        : [...current, { item, quantity: 1 }],
    );
  }

  function setQuantity(id: string, quantity: number) {
    setLines((current) =>
      current.map((line) => (line.item.product.id === id ? { ...line, quantity } : line)),
    );
  }

  function removeItem(id: string) {
    setLines((current) => current.filter((line) => line.item.product.id !== id));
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
          <Button size="sm" disabled={lines.length === 0} title="Em breve">
            <ButtonIcon size="sm">
              <PackagePlus />
            </ButtonIcon>
            Registrar entrada
            {lines.length > 0 && ` · ${plural(lines.length, "item", "itens")}`}
          </Button>
        </div>
      </header>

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
            {lines.map(({ item, quantity }) => (
              <tr key={item.product.id} className="border-b border-border">
                <td className={bodyCell}>
                  <div className="flex items-center gap-3.5">
                    <img
                      src={getProductImage(item.product.image)}
                      alt=""
                      loading="lazy"
                      className="size-10 shrink-0 rounded bg-bg object-cover"
                    />
                    <div className="flex flex-col gap-0.75">
                      <span className="font-sans text-sm font-semibold text-fg">
                        {item.product.name}
                      </span>
                      <span className="font-mono text-xs text-muted">{item.sku}</span>
                    </div>
                  </div>
                </td>
                <td
                  className={`${bodyCell} text-right font-display text-[15px] font-semibold text-text-secondary tabular-nums`}
                >
                  {item.available}
                </td>
                <td className={bodyCell}>
                  <QuantityStepper.Root
                    variant="input"
                    value={quantity}
                    onValueChange={(value) => setQuantity(item.product.id, value)}
                    min={1}
                    max={9999}
                    aria-label={`Quantidade de ${item.product.name}`}
                    className="flex justify-center"
                  >
                    <QuantityStepper.Decrement />
                    <QuantityStepper.Input aria-label={`Quantidade de ${item.product.name}`} />
                    <QuantityStepper.Increment />
                  </QuantityStepper.Root>
                </td>
                <td className={bodyCell}>
                  <div className="flex items-center justify-end gap-1.5">
                    <StockValue tone="positive" size="sm">
                      +{quantity}
                    </StockValue>
                    <StockValue>{item.available + quantity}</StockValue>
                  </div>
                </td>
                <td className={`${bodyCell} text-right`}>
                  <IconButton
                    tone="danger"
                    aria-label={`Remover ${item.product.name} do lote`}
                    onClick={() => removeItem(item.product.id)}
                  >
                    <X aria-hidden />
                  </IconButton>
                </td>
              </tr>
            ))}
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
