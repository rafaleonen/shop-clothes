import { Check, CircleCheck, TriangleAlert } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import { useCategories } from "../requests/categories";
import { useProduct, type CatalogProduct } from "../requests/products";
import { useStock, useStockMovements, type StockLevel } from "../requests/stock";
import { isApiError } from "../shared/api";
import { resolveProductImage } from "../shared/data/catalog";
import { formatShortDateTime } from "../shared/lib/format";
import { cn } from "../shared/lib/tv";
import {
  Breadcrumb,
  Button,
  ButtonIcon,
  Field,
  FormCard,
  HistoryItem,
  Input,
  QuantityStepper,
  ResultRow,
  SegmentedControl,
  Select,
  StockValue,
  Textarea,
} from "../shared/ui";
import {
  adjustErrorMessage,
  adjustmentTypes,
  availableAfter,
  describeMovement,
  minimumStatus,
  movementReasons,
  quantityRange,
  RECENT_MOVEMENTS,
  STOCK_PATH,
  typeOrder,
  useAdjustStock,
  type AdjustmentType,
} from "./admin-stock-adjust.logic";

function Stat({ label, value, className }: { label: string; value: string | number; className?: string }) {
  return (
    <div className="flex w-24 shrink-0 flex-col gap-1">
      <dt className="font-ui text-xs text-muted">{label}</dt>
      <dd className={cn("font-display text-2xl font-bold text-fg tabular-nums", className)}>{value}</dd>
    </div>
  );
}

function RecentMovements({ productId }: { productId: string }) {
  const movements = useStockMovements(productId, { pageSize: RECENT_MOVEMENTS });
  const items = movements.data?.pages[0]?.items ?? [];

  return (
    <section
      aria-labelledby="adjust-history-title"
      className="flex flex-col gap-3.5 rounded-lg border border-border bg-surface p-6"
    >
      <h2 id="adjust-history-title" className="font-display text-title text-fg">
        Últimas movimentações
      </h2>
      {movements.isPending ? (
        <div aria-busy aria-label="Carregando movimentações" className="flex flex-col gap-3.5">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-8 animate-pulse rounded bg-bg" />
          ))}
        </div>
      ) : movements.isError ? (
        <div className="flex flex-col items-start gap-3">
          <p className="font-ui text-caption text-muted">Não foi possível carregar as movimentações.</p>
          <Button variant="secondary" size="sm" onClick={() => movements.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : items.length > 0 ? (
        <ul className="flex flex-col gap-3.5">
          {items.map((movement) => {
            const view = describeMovement(movement);
            const Icon = view.icon;
            return (
              <HistoryItem.Root key={movement.id}>
                <HistoryItem.Icon>
                  <Icon />
                </HistoryItem.Icon>
                <HistoryItem.Content>
                  <HistoryItem.Title>{view.title}</HistoryItem.Title>
                  <HistoryItem.Date dateTime={movement.occurredAt}>
                    {formatShortDateTime(movement.occurredAt)}
                  </HistoryItem.Date>
                </HistoryItem.Content>
                <StockValue tone={view.tone}>{view.quantity}</StockValue>
              </HistoryItem.Root>
            );
          })}
        </ul>
      ) : (
        <p className="font-ui text-caption text-muted">Nenhuma movimentação registrada.</p>
      )}
    </section>
  );
}

function StockAdjustForm({ product, stock }: { product: CatalogProduct; stock: StockLevel }) {
  const navigate = useNavigate();
  const stockLink = useRouterLink(STOCK_PATH);
  const typeLabelId = useId();
  const categories = useCategories();
  const save = useAdjustStock();

  const [type, setType] = useState<AdjustmentType>("entrada");
  const [quantity, setQuantity] = useState(() => quantityRange("entrada", stock.available).initial);
  // Motivo, observação e mínimo ficam só na tela: a API ainda não recebe esses dados.
  const [minimum, setMinimum] = useState("");

  const range = quantityRange(type, stock.available);
  const nextAvailable = availableAfter(type, stock.available, quantity);
  const nextOnHand = type === "entrada" ? stock.onHand + quantity : stock.onHand - quantity;
  const status = minimum === "" ? null : minimumStatus(stock.available, nextAvailable, Number(minimum));
  const StatusIcon = status?.tone === "ok" ? CircleCheck : TriangleAlert;
  const categoryName = categories.data?.find((category) => category.id === product.categoryId)?.name;
  const canSave = quantity >= 1 && quantity <= range.max && !save.isPending;

  function changeType(next: string) {
    const nextType = next as AdjustmentType;
    setType(nextType);
    setQuantity(quantityRange(nextType, stock.available).initial);
    save.reset();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    try {
      await save.adjust(type, { productId: product.id, quantity });
      navigate(STOCK_PATH);
    } catch {
      // A mensagem vem de `save.error`.
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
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
              <Breadcrumb.Page>{product.sku}</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.Root>
          <h1 className="font-display text-h2 text-fg">Ajustar estoque</h1>
        </div>
        <div className="flex items-center gap-3">
          <Button type="button" size="sm" variant="secondary" onClick={() => navigate(STOCK_PATH)}>
            Cancelar
          </Button>
          <Button type="submit" size="sm" disabled={!canSave}>
            <ButtonIcon size="sm">
              <Check />
            </ButtonIcon>
            {save.isPending ? "Salvando…" : "Salvar ajuste"}
          </Button>
        </div>
      </header>

      {save.error ? (
        <p role="alert" className="rounded border border-danger/40 bg-danger/8 px-4 py-3 font-ui text-caption text-falhou">
          {adjustErrorMessage(save.error)}
        </p>
      ) : null}

      <section
        aria-label="Situação atual"
        className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-lg border border-border bg-surface px-6 py-5"
      >
        <div className="flex min-w-60 flex-1 items-center gap-4">
          <img
            src={resolveProductImage(product)}
            alt=""
            className="size-14 shrink-0 rounded bg-bg object-cover"
          />
          <div className="flex flex-col gap-1">
            <p className="font-display text-title text-fg">{product.name}</p>
            <p className="font-mono text-xs text-muted">
              {categoryName ? `${product.sku} · ${categoryName}` : product.sku}
            </p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-8">
          <Stat label="Disponível" value={stock.available} className={stock.available === 0 ? "text-falhou" : undefined} />
          <Stat label="Reservado" value={stock.reserved} />
          <Stat label="Físico" value={stock.onHand} />
          <Stat label="A caminho" value="—" className="text-text-secondary" />
          <Stat label="Mínimo" value="—" className="text-text-secondary" />
        </dl>
      </section>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <FormCard.Root className="min-w-0 flex-1">
          <FormCard.Header>
            <FormCard.Title>Movimentação</FormCard.Title>
            <FormCard.Description>
              Entrada soma ao estoque físico; saída tira do disponível (o reservado por pedidos não muda).
            </FormCard.Description>
          </FormCard.Header>

          <div className="flex flex-col gap-2">
            <span id={typeLabelId} className="font-ui text-xs font-semibold text-text-secondary">
              Tipo de ajuste
            </span>
            <SegmentedControl.Root aria-labelledby={typeLabelId} value={type} onValueChange={changeType}>
              {typeOrder.map((value) => {
                const { label, icon: Icon } = adjustmentTypes[value];
                return (
                  <SegmentedControl.Item key={value} value={value}>
                    <Icon aria-hidden />
                    {label}
                  </SegmentedControl.Item>
                );
              })}
            </SegmentedControl.Root>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row">
            <Field.Root>
              <Field.Label>Quantidade</Field.Label>
              <QuantityStepper.Root
                variant="field"
                value={quantity}
                onValueChange={setQuantity}
                min={range.min}
                max={range.max}
                className="self-start"
              >
                <QuantityStepper.Decrement />
                <QuantityStepper.Input aria-label={undefined} />
                <QuantityStepper.Increment />
              </QuantityStepper.Root>
              {type === "saida" && stock.available === 0 ? (
                <Field.Hint>Sem unidades disponíveis para saída.</Field.Hint>
              ) : null}
            </Field.Root>

            <Field.Root className="min-w-0 flex-1">
              <Field.Label>Motivo</Field.Label>
              <Select.Root key={type} name="reason" defaultValue={movementReasons[type][0]}>
                <Select.Trigger variant="field">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {movementReasons[type].map((reason) => (
                    <Select.Item key={reason} value={reason}>
                      {reason}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </Field.Root>
          </div>

          <Field.Root>
            <Field.Label>Observação (opcional)</Field.Label>
            <Textarea
              name="note"
              className="h-24"
              placeholder="Ex.: Nota fiscal 48213, lote de reposição de dezembro."
            />
          </Field.Root>

          <Field.Root>
            <Field.Label>Estoque mínimo</Field.Label>
            <Input.Root className="w-50">
              <Input.Control
                name="minimum"
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="—"
                value={minimum}
                onChange={(event) => {
                  const value = event.target.value;
                  setMinimum(value === "" ? "" : String(Math.max(0, Math.trunc(Number(value)) || 0)));
                }}
              />
              <Input.Suffix>un.</Input.Suffix>
            </Input.Root>
          </Field.Root>
        </FormCard.Root>

        <div className="flex w-full flex-col gap-6 lg:w-90 lg:shrink-0">
          <section
            aria-labelledby="adjust-result-title"
            aria-live="polite"
            className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-6"
          >
            <h2 id="adjust-result-title" className="font-display text-title text-fg">
              Resultado do ajuste
            </h2>
            <ResultRow label="Disponível" before={stock.available} after={nextAvailable} />
            <ResultRow label="Físico" before={stock.onHand} after={nextOnHand} />
            {status ? (
              <p
                className={cn(
                  "inline-flex items-center gap-1.5 self-start rounded px-2.5 py-1.5 font-ui text-xs font-semibold",
                  status.tone === "ok" ? "bg-positivo-kpi/12 text-entregue" : "bg-danger/12 text-falhou",
                )}
              >
                <StatusIcon aria-hidden className="size-3.5 shrink-0" />
                {status.label}
              </p>
            ) : null}
          </section>

          <RecentMovements productId={product.id} />
        </div>
      </div>
    </form>
  );
}

function ProductNotFound({ id }: { id: string }) {
  const stockLink = useRouterLink(STOCK_PATH);
  return (
    <div className="flex flex-col items-start gap-3">
      <h1 className="font-display text-h2 text-fg">Produto não encontrado</h1>
      <p className="font-ui text-caption text-muted">
        Nenhum produto com estoque com o id “{id}”.{" "}
        <a
          href={stockLink.href}
          onClick={stockLink.onClick}
          className="text-accent-soft underline-offset-2 hover:underline"
        >
          Voltar para Estoque
        </a>
      </p>
    </div>
  );
}

/** Ajuste de estoque de um produto (`/admin/stock/:id`): produto e saldo vêm da API. */
export function AdminStockAdjustPage() {
  const { id = "" } = useParams();
  const product = useProduct(id);
  const stock = useStock(id);

  if (product.isPending || stock.isPending) {
    return (
      <div aria-busy aria-label="Carregando estoque do produto" className="flex flex-col gap-6">
        <div className="h-16 w-1/3 animate-pulse rounded bg-surface" />
        <div className="h-24 animate-pulse rounded-lg bg-surface" />
        <div className="h-80 animate-pulse rounded-lg bg-surface" />
      </div>
    );
  }

  const error = product.error ?? stock.error;
  if (error) {
    const status = isApiError(error) ? error.status : 0;
    // Id malformado (400), produto inexistente ou sem linha de estoque (404).
    if (status === 400 || status === 404) return <ProductNotFound id={id} />;
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="font-display text-h2 text-fg">Não foi possível carregar o estoque</h1>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            if (product.isError) void product.refetch();
            if (stock.isError) void stock.refetch();
          }}
        >
          Tentar de novo
        </Button>
      </div>
    );
  }

  // `key`: trocar de produto recomeça o formulário.
  return <StockAdjustForm key={id} product={product.data!} stock={stock.data!} />;
}
