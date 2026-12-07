import {
  ClipboardCheck,
  CreditCard,
  Hourglass,
  PackageCheck,
  Truck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { getProductImage, products } from "../../shared/data/catalog";
import type { Order, OrderStep } from "../../shared/data/orders";
import {
  formatDate,
  formatDateTime,
  formatPrice,
} from "../../shared/lib/format";
import { cn } from "../../shared/lib/tv";
import { OrderCard, StatusTag, Timeline } from "../../shared/ui";

const steps: Record<OrderStep, { label: string; icon: LucideIcon }> = {
  received: { label: "Pedido recebido", icon: ClipboardCheck },
  awaiting_payment: { label: "Aguardando pagamento", icon: Hourglass },
  payment_approved: { label: "Pagamento aprovado", icon: CreditCard },
  payment_failed: { label: "Pagamento recusado", icon: XCircle },
  shipped: { label: "Produto enviado", icon: Truck },
  delivered: { label: "Pedido entregue", icon: PackageCheck },
};

const productsById = new Map(products.map((product) => [product.id, product]));

const sectionTitle =
  "font-ui text-xs font-semibold tracking-[2px] text-muted uppercase";

function pluralizeItems(count: number) {
  return `${count} ${count === 1 ? "item" : "itens"}`;
}

type OrderDetailsCardProps = {
  order: Order;
  defaultExpanded?: boolean;
};

/** Card de pedido com cabeçalho resumido e detalhes (itens + acompanhamento) expansíveis. */
export function OrderDetailsCard({
  order,
  defaultExpanded = false,
}: OrderDetailsCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const detailsId = useId();

  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = order.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const total = subtotal + order.shipping;

  return (
    <OrderCard.Root className={cn(expanded && "border-accent/35")}>
      <OrderCard.Header className="gap-10">
        <OrderCard.Id>
          <OrderCard.Title>Pedido #{order.number}</OrderCard.Title>
          <OrderCard.Meta>
            Realizado em {formatDate(order.createdAt)} ·{" "}
            {pluralizeItems(itemCount)}
          </OrderCard.Meta>
        </OrderCard.Id>

        <div className="flex w-30 shrink-0 flex-col items-end gap-1">
          <span className="font-ui text-xs text-muted">Total</span>
          <OrderCard.Total>{formatPrice(total)}</OrderCard.Total>
        </div>

        <div className="w-27.5] shrink-0">
          <StatusTag status={order.status} className="py-1.25" />
        </div>

        <OrderCard.Toggle
          expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded((value) => !value)}
          className="aria-expanded:bg-white/5 aria-expanded:text-fg"
        />
      </OrderCard.Header>

      {expanded && (
        <OrderCard.Body id={detailsId} className="flex gap-14 px-7 pt-7 pb-8">
          <section className="flex min-w-0 flex-1 flex-col gap-1">
            <h4 className={sectionTitle}>Itens do pedido</h4>
            <ul>
              {order.items.map((item) => {
                const product = productsById.get(item.productId);
                if (!product) return null;
                return (
                  <li
                    key={`${item.productId}-${item.size}-${item.color}`}
                    className="flex items-center gap-4 border-b border-border py-3.5"
                  >
                    <img
                      src={getProductImage(product.image)}
                      alt={product.name}
                      className="size-16 shrink-0 rounded object-cover"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate font-display text-base font-semibold text-fg">
                        {product.name}
                      </span>
                      <span className="font-ui text-caption text-muted">
                        {item.color} · {item.size} · {item.quantity}x
                      </span>
                    </div>
                    <span className="shrink-0 font-display text-base font-semibold text-fg">
                      {formatPrice(item.unitPrice * item.quantity)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-between pt-3.5 font-sans text-sm">
              <span className="text-muted">Frete</span>
              <span className="font-semibold text-fg">
                {order.shipping === 0 ? "Grátis" : formatPrice(order.shipping)}
              </span>
            </div>
          </section>

          <section className="flex w-95 shrink-0 flex-col gap-5">
            <h4 className={sectionTitle}>Acompanhamento</h4>
            <Timeline.Root>
              {order.events.map((event, index) => {
                const { label, icon: Icon } = steps[event.step];
                const isCurrent = index === order.events.length - 1;
                return (
                  <Timeline.Step
                    key={event.step}
                    state={isCurrent ? "current" : "done"}
                  >
                    <Timeline.Icon>
                      <Icon />
                    </Timeline.Icon>
                    <Timeline.Content>
                      <Timeline.Title>{label}</Timeline.Title>
                      <Timeline.Date dateTime={event.date}>
                        {formatDateTime(event.date)}
                      </Timeline.Date>
                    </Timeline.Content>
                  </Timeline.Step>
                );
              })}
            </Timeline.Root>
          </section>
        </OrderCard.Body>
      )}
    </OrderCard.Root>
  );
}
