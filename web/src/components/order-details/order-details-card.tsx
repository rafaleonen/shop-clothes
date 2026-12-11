import {
  CreditCard,
  Hourglass,
  ImageOff,
  PackageCheck,
  PackageX,
  RotateCcw,
  Truck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import {
  ordersKeys,
  useMyOrderHistory,
  type OrderItem,
  type OrderListItem,
  type OrderStatus,
} from "../../requests/orders";
import { resolveProductImage } from "../../shared/data/catalog";
import {
  formatDate,
  formatDateTime,
  formatPrice,
} from "../../shared/lib/format";
import { Button, OrderCard, StatusTag, Timeline } from "../../shared/ui";
import { orderTagStatus } from "./order-status";

const steps: Record<OrderStatus, { label: string; icon: LucideIcon }> = {
  PENDING: { label: "Aguardando pagamento", icon: Hourglass },
  PAID: { label: "Pagamento aprovado", icon: CreditCard },
  PAYMENT_FAILED: { label: "Pagamento recusado", icon: XCircle },
  SHIPPED: { label: "Produto enviado", icon: Truck },
  DELIVERED: { label: "Pedido entregue", icon: PackageCheck },
  DELIVERY_FAILED: { label: "Falha na entrega", icon: PackageX },
  REFUNDED: { label: "Pagamento estornado", icon: RotateCcw },
};

const sectionTitle =
  "font-ui text-xs font-semibold tracking-[2px] text-muted uppercase";

function pluralizeItems(count: number) {
  return `${count} ${count === 1 ? "item" : "itens"}`;
}

type OrderDetailsCardProps = {
  /** Item de "meus pedidos": traz o `number` (o "#123" da tela). */
  order: OrderListItem;
  defaultExpanded?: boolean;
};

/**
 * Card de pedido da loja: cabeçalho resumido e detalhes expansíveis (itens com o
 * preço da compra e acompanhamento). O histórico só é buscado ao expandir.
 */
export function OrderDetailsCard({
  order,
  defaultExpanded = false,
}: OrderDetailsCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const detailsId = useId();
  const { number } = order;
  const queryClient = useQueryClient();

  // A lista foi atualizada e o status mudou: o acompanhamento também mudou.
  const lastStatus = useRef(order.status);
  useEffect(() => {
    if (lastStatus.current === order.status) return;
    lastStatus.current = order.status;
    void queryClient.invalidateQueries({
      queryKey: ordersKeys.myHistory(order.id),
    });
  }, [order.id, order.status, queryClient]);

  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <OrderCard.Root open={expanded}>
      <OrderCard.Header className="gap-10">
        <OrderCard.Id>
          <OrderCard.Title>Pedido #{number}</OrderCard.Title>
          <OrderCard.Meta>
            Realizado em {formatDate(order.placedAt)} ·{" "}
            {pluralizeItems(itemCount)} · Cartão final {order.cardLast4}
          </OrderCard.Meta>
        </OrderCard.Id>

        <div className="flex w-30 shrink-0 flex-col items-end gap-1">
          <span className="font-ui text-xs text-muted">Total</span>
          <OrderCard.Total>{formatPrice(order.totalCents)}</OrderCard.Total>
        </div>

        <div className="w-32 shrink-0">
          <StatusTag status={orderTagStatus[order.status]} className="py-1.25" />
        </div>

        <OrderCard.Toggle
          expanded={expanded}
          aria-controls={detailsId}
          aria-label={`${expanded ? "Recolher" : "Ver"} detalhes do pedido #${number}`}
          onClick={() => setExpanded((value) => !value)}
          className="aria-expanded:bg-white/5 aria-expanded:text-fg"
        />
      </OrderCard.Header>

      {expanded && (
        <OrderCard.Body id={detailsId} className="flex gap-14 px-7 pt-7 pb-8">
          <section className="flex min-w-0 flex-1 flex-col gap-1">
            <h4 className={sectionTitle}>Itens do pedido</h4>
            <ul>
              {order.items.map((item) => (
                <OrderItemRow key={item.id} item={item} />
              ))}
            </ul>
            <div className="flex justify-between pt-3.5 font-sans text-sm">
              <span className="text-muted">Frete</span>
              <span className="font-semibold text-fg">Grátis</span>
            </div>
            {order.failureReason && (
              <p className="pt-3.5 font-ui text-[13px] text-falhou">
                {order.failureReason}
              </p>
            )}
          </section>

          <section className="flex w-95 shrink-0 flex-col gap-5">
            <h4 className={sectionTitle}>Acompanhamento</h4>
            <OrderTimeline orderId={order.id} />
          </section>
        </OrderCard.Body>
      )}
    </OrderCard.Root>
  );
}

function OrderItemRow({ item }: { item: OrderItem }) {
  // O pedido guarda nome, SKU e preço da compra; a imagem vem do SKU.
  const image = resolveProductImage({ sku: item.sku, imageUrl: null });
  return (
    <li className="flex items-center gap-4 border-b border-border py-3.5">
      {image ? (
        <img
          src={image}
          alt={item.productName}
          className="size-16 shrink-0 rounded object-cover"
        />
      ) : (
        <div className="flex size-16 shrink-0 items-center justify-center rounded bg-surface text-muted">
          <ImageOff aria-hidden className="size-5" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate font-display text-base font-semibold text-fg">
          {item.productName}
        </span>
        <span className="font-ui text-caption text-muted">
          {formatPrice(item.unitPriceCents)} · {item.quantity}x
        </span>
      </div>
      <span className="shrink-0 font-display text-base font-semibold text-fg">
        {formatPrice(item.subtotalCents)}
      </span>
    </li>
  );
}

function OrderTimeline({ orderId }: { orderId: string }) {
  const history = useMyOrderHistory(orderId);

  if (history.isPending) {
    return (
      <p aria-busy className="font-ui text-[13px] text-muted">
        Carregando acompanhamento…
      </p>
    );
  }

  if (history.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="font-ui text-[13px] text-text-secondary">
          Não foi possível carregar o acompanhamento.
        </p>
        <Button variant="secondary" size="sm" onClick={() => history.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  return (
    <Timeline.Root>
      {history.data.map((entry, index) => {
        const { label, icon: Icon } = steps[entry.status];
        const isCurrent = index === history.data.length - 1;
        return (
          <Timeline.Step
            key={`${entry.status}-${entry.occurredAt}`}
            state={isCurrent ? "current" : "done"}
          >
            <Timeline.Icon>
              <Icon />
            </Timeline.Icon>
            <Timeline.Content>
              <Timeline.Title>{label}</Timeline.Title>
              {entry.reason && (
                <span className="font-ui text-[13px] text-text-secondary">
                  {entry.reason}
                </span>
              )}
              <Timeline.Date dateTime={entry.occurredAt}>
                {formatDateTime(entry.occurredAt)}
              </Timeline.Date>
            </Timeline.Content>
          </Timeline.Step>
        );
      })}
    </Timeline.Root>
  );
}
