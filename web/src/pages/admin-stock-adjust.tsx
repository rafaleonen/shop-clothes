import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CircleCheck,
  Equal,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useRouterLink } from "../components/layout/use-router-link";
import {
  movementReasons,
  stockItems,
  stockMovements,
  type StockItem,
  type StockMovement,
  type StockMovementType,
} from "../shared/data/admin-stock";
import { categoryLabels, getProductImage } from "../shared/data/catalog";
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

const STOCK_PATH = "/admin/stock";

type AdjustmentType = {
  label: string;
  icon: LucideIcon;
};

const adjustmentTypes: Record<StockMovementType, AdjustmentType> = {
  entrada: {
    label: "Entrada",
    icon: ArrowDownToLine,
  },
  saida: {
    label: "Saída",
    icon: ArrowUpFromLine,
  },
  definir: {
    label: "Definir quantidade",
    icon: Equal,
  },
};

const typeOrder: StockMovementType[] = ["entrada", "saida", "definir"];

/** Limites e valor inicial da quantidade para cada tipo de ajuste. */
function quantityRange(type: StockMovementType, available: number) {
  if (type === "entrada") return { min: 1, max: 9999, initial: 10 };
  if (type === "saida") {
    return { min: Math.min(1, available), max: available, initial: Math.min(1, available) };
  }
  return { min: 0, max: 9999, initial: available };
}

function availableAfter(type: StockMovementType, available: number, quantity: number) {
  if (type === "entrada") return available + quantity;
  if (type === "saida") return available - quantity;
  return quantity;
}

type MinimumStatus = { tone: "ok" | "low"; label: string };

function minimumStatus(before: number, after: number, minimum: number): MinimumStatus {
  const wasLow = before < minimum;
  const isLow = after < minimum;
  if (isLow) {
    return { tone: "low", label: wasLow ? "Continua abaixo do mínimo" : "Fica abaixo do mínimo" };
  }
  return { tone: "ok", label: wasLow ? "Volta a ficar acima do mínimo" : "Continua acima do mínimo" };
}

const movementTone = { entrada: "positive", saida: "negative", definir: "neutral" } as const;

function movementQuantity({ type, quantity }: StockMovement) {
  if (type === "entrada") return `+${quantity}`;
  if (type === "saida") return `−${quantity}`;
  return `= ${quantity}`;
}

function Stat({ label, value, className }: { label: string; value: string | number; className?: string }) {
  return (
    <div className="flex w-24 shrink-0 flex-col gap-1">
      <dt className="font-ui text-xs text-muted">{label}</dt>
      <dd className={cn("font-display text-2xl font-bold text-fg tabular-nums", className)}>{value}</dd>
    </div>
  );
}

function StockAdjustForm({ item }: { item: StockItem }) {
  const navigate = useNavigate();
  const stockLink = useRouterLink(STOCK_PATH);
  const typeLabelId = useId();

  const [type, setType] = useState<StockMovementType>("entrada");
  const [quantity, setQuantity] = useState(() => quantityRange("entrada", item.available).initial);
  const [minimum, setMinimum] = useState(item.minimum);

  const range = quantityRange(type, item.available);
  const nextAvailable = availableAfter(type, item.available, quantity);
  const nextOnHand = nextAvailable + item.reserved;
  const status = minimumStatus(item.available, nextAvailable, minimum);
  const StatusIcon = status.tone === "ok" ? CircleCheck : TriangleAlert;
  const movements = stockMovements[item.product.id] ?? [];

  function changeType(next: string) {
    const nextType = next as StockMovementType;
    setType(nextType);
    setQuantity(quantityRange(nextType, item.available).initial);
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
              <Breadcrumb.Page>{item.sku}</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.Root>
          <h1 className="font-display text-h2 text-fg">Ajustar estoque</h1>
        </div>
        <div className="flex items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => navigate(STOCK_PATH)}>
            Cancelar
          </Button>
          <Button size="sm" title="Em breve">
            <ButtonIcon size="sm">
              <Check />
            </ButtonIcon>
            Salvar ajuste
          </Button>
        </div>
      </header>

      <section
        aria-label="Situação atual"
        className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-lg border border-border bg-surface px-6 py-5"
      >
        <div className="flex min-w-60 flex-1 items-center gap-4">
          <img
            src={getProductImage(item.product.image)}
            alt=""
            className="size-14 shrink-0 rounded bg-bg object-cover"
          />
          <div className="flex flex-col gap-1">
            <p className="font-display text-title text-fg">{item.product.name}</p>
            <p className="font-mono text-xs text-muted">
              {item.sku} · {categoryLabels[item.product.category]}
            </p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-8">
          <Stat label="Disponível" value={item.available} className={item.low ? "text-falhou" : undefined} />
          <Stat label="Reservado" value={item.reserved} />
          <Stat label="Físico" value={item.onHand} />
          <Stat
            label="A caminho"
            value={item.incoming > 0 ? `+${item.incoming}` : 0}
            className={item.incoming > 0 ? "text-pago" : "text-text-secondary"}
          />
          <Stat label="Mínimo" value={item.minimum} className="text-text-secondary" />
        </dl>
      </section>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <FormCard.Root className="min-w-0 flex-1">
          <FormCard.Header>
            <FormCard.Title>Movimentação</FormCard.Title>
            <FormCard.Description>
              Escolha o tipo e a quantidade a ajustar no estoque disponível.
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
              <Field.Label>{type === "definir" ? "Nova quantidade" : "Quantidade"}</Field.Label>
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
                value={minimum}
                onChange={(event) => setMinimum(Math.max(0, Number(event.target.value) || 0))}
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
            <ResultRow label="Disponível" before={item.available} after={nextAvailable} />
            <ResultRow label="Físico" before={item.onHand} after={nextOnHand} />
            <p
              className={cn(
                "inline-flex items-center gap-1.5 self-start rounded px-2.5 py-1.5 font-ui text-xs font-semibold",
                status.tone === "ok" ? "bg-positivo-kpi/12 text-entregue" : "bg-danger/12 text-falhou",
              )}
            >
              <StatusIcon aria-hidden className="size-3.5 shrink-0" />
              {status.label}
            </p>
          </section>

          <section
            aria-labelledby="adjust-history-title"
            className="flex flex-col gap-3.5 rounded-lg border border-border bg-surface p-6"
          >
            <h2 id="adjust-history-title" className="font-display text-title text-fg">
              Últimas movimentações
            </h2>
            {movements.length > 0 ? (
              <ul className="flex flex-col gap-3.5">
                {movements.map((movement) => {
                  const Icon = adjustmentTypes[movement.type].icon;
                  return (
                    <HistoryItem.Root key={`${movement.occurredAt}-${movement.title}`}>
                      <HistoryItem.Icon>
                        <Icon />
                      </HistoryItem.Icon>
                      <HistoryItem.Content>
                        <HistoryItem.Title>{movement.title}</HistoryItem.Title>
                        <HistoryItem.Date dateTime={movement.occurredAt}>
                          {formatShortDateTime(movement.occurredAt)}
                        </HistoryItem.Date>
                      </HistoryItem.Content>
                      <StockValue
                        tone={movementTone[movement.type]}
                        className={movement.type === "definir" ? "text-text-secondary" : undefined}
                      >
                        {movementQuantity(movement)}
                      </StockValue>
                    </HistoryItem.Root>
                  );
                })}
              </ul>
            ) : (
              <p className="font-ui text-caption text-muted">Nenhuma movimentação registrada.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** Ajuste de estoque de um produto (`/admin/stock/:id`). */
export function AdminStockAdjustPage() {
  const { id } = useParams();
  const stockLink = useRouterLink(STOCK_PATH);
  const item = stockItems.find((stock) => stock.product.id === id);

  if (!item) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="font-display text-h2 text-fg">Produto não encontrado</h1>
        <p className="font-ui text-caption text-muted">
          Nenhum produto com o id “{id}”.{" "}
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

  return <StockAdjustForm key={item.product.id} item={item} />;
}
