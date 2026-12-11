import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { OrderDetailsCard } from "../components/order-details";
import { useMyOrders, type OrderListItem, type OrderStatus } from "../requests/orders";
import { useSession } from "../requests/sessions";
import { Button } from "../shared/ui";

const PAGE_SIZE = 10;

/** Status que ainda vão mudar sozinhos e merecem acompanhamento na tela. */
const MONITORED_STATUSES = new Set<OrderStatus>(["PENDING", "SHIPPED"]);
const MONITOR_INTERVAL_MS = 60_000;

/** Atualiza a cada minuto enquanto houver pedido aguardando pagamento ou em entrega. */
function monitorInterval(orders: OrderListItem[]) {
  return orders.some((order) => MONITORED_STATUSES.has(order.status))
    ? MONITOR_INTERVAL_MS
    : false;
}

/** Pedidos do usuário logado na loja, do mais recente para o mais antigo. */
export function OrdersPage() {
  const navigate = useNavigate();
  const session = useSession("store");
  const loggedIn = Boolean(session.data);
  const orders = useMyOrders(
    { pageSize: PAGE_SIZE },
    { enabled: loggedIn, refetchInterval: monitorInterval },
  );

  if (session.isPending || (loggedIn && orders.isPending)) {
    return (
      <OrdersShell>
        <ul aria-busy aria-label="Carregando pedidos" className="flex flex-col gap-4">
          {Array.from({ length: 3 }, (_, index) => (
            <li key={index} className="h-24 animate-pulse rounded-lg bg-surface" />
          ))}
        </ul>
      </OrdersShell>
    );
  }

  if (!loggedIn) {
    return (
      <OrdersShell>
        <div className="flex flex-col items-start gap-3">
          <p className="font-sans text-body-lg text-text-secondary">
            Entre para ver seus pedidos.
          </p>
          <p className="font-ui text-[13px] text-muted">
            Selecione um usuário e clique em{" "}
            <strong className="text-text-secondary">Logar</strong>, no topo da
            página.
          </p>
        </div>
      </OrdersShell>
    );
  }

  if (orders.isError) {
    return (
      <OrdersShell>
        <div className="flex flex-col items-start gap-4">
          <p className="font-sans text-body text-text-secondary">
            Não foi possível carregar seus pedidos.
          </p>
          <Button variant="secondary" size="sm" onClick={() => orders.refetch()}>
            Tentar de novo
          </Button>
        </div>
      </OrdersShell>
    );
  }

  const items = orders.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <OrdersShell>
      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-6">
          <p className="font-sans text-body-lg text-text-secondary">
            Você ainda não fez nenhum pedido.
          </p>
          <Button size="sm" onClick={() => navigate("/catalog")}>
            Ver produtos
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((order, index) => (
            <li key={order.id}>
              <OrderDetailsCard order={order} defaultExpanded={index === 0} />
            </li>
          ))}
        </ul>
      )}

      {orders.hasNextPage && (
        <Button
          variant="secondary"
          size="sm"
          className="self-center"
          disabled={orders.isFetchingNextPage}
          onClick={() => orders.fetchNextPage()}
        >
          {orders.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
        </Button>
      )}
    </OrdersShell>
  );
}

function OrdersShell({ children }: { children: ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-4 px-6 pt-18 pb-30 md:px-20 xl:px-60">
      <header className="flex flex-col gap-2.5 pb-5">
        <p className="font-ui text-eyebrow text-accent uppercase">Minha conta</p>
        <h1 className="font-display text-h1 text-fg">Meus pedidos</h1>
      </header>
      {children}
    </section>
  );
}
