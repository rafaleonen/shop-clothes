import { Info, Send } from "lucide-react";
import { orderTagStatus } from "../components/order-details";
import { useOrdersPage, useShipOrder } from "../requests/orders";
import { isApiError } from "../shared/api";
import { useCursorPages, useDebouncedSearchParam } from "../shared/hooks";
import { formatDate, formatPrice } from "../shared/lib/format";
import { cn } from "../shared/lib/tv";
import { Button, ButtonIcon, Pagination, SearchInput, StatusTag } from "../shared/ui";

const PAGE_SIZE = 10;

const headCell =
  "px-0 py-3 text-left font-ui text-label font-semibold text-muted first:pl-6 last:pr-6";
const bodyCell = "py-[13px] first:pl-6 last:pr-6";

/** Pedidos de todos os clientes (`GET /orders`, token admin), com busca em `?search=`. */
export function AdminOrdersPage() {
  const { value, setValue, search } = useDebouncedSearchParam();

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Pedidos</h1>
          <p className="font-ui text-caption text-muted">
            Do mais recente para o mais antigo
          </p>
        </div>
        <SearchInput
          placeholder="Buscar pedido ou cliente"
          aria-label="Buscar pedido ou cliente"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </header>

      {/* Busca nova volta para a primeira página. */}
      <OrdersTable key={search} search={search} />
    </>
  );
}

function OrdersTable({ search }: { search: string }) {
  const { cursor, pageNumber, hasPrevious, previous, next } = useCursorPages();
  const ship = useShipOrder();
  const page = useOrdersPage({
    pageSize: PAGE_SIZE,
    // Número (`123` ou `#123`) ou nome do cliente: a API decide.
    search: search || undefined,
    cursor,
  });

  if (page.isPending) {
    return (
      <div
        aria-busy
        aria-label="Carregando pedidos"
        className="flex flex-col gap-px overflow-hidden rounded-lg border border-border bg-surface"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-15 animate-pulse bg-white/2" />
        ))}
      </div>
    );
  }

  if (page.isError) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-lg border border-border bg-surface px-6 py-10">
        <p className="font-sans text-sm text-text-secondary">
          Não foi possível carregar os pedidos.
        </p>
        <Button variant="secondary" size="sm" onClick={() => page.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const orders = page.data.items;
  const nextCursor = page.isPlaceholderData ? null : page.data.nextCursor;
  const shippingId = ship.isPending ? ship.variables : undefined;
  // O número do pedido que falhou (a mutation só guarda o id).
  const failedNumber = orders.find((order) => order.id === ship.variables)?.number;

  return (
    <>
      {ship.error && (
        <p
          role="alert"
          className="rounded border border-danger/40 bg-danger/8 px-4 py-3 font-ui text-caption text-falhou"
        >
          {shipErrorMessage(ship.error, failedNumber)}
        </p>
      )}
      <div
        aria-busy={page.isPlaceholderData || undefined}
        className={cn(
          "overflow-x-auto rounded-lg border border-border bg-surface transition-opacity",
          page.isPlaceholderData && "opacity-60",
        )}
      >
        <table className="w-full min-w-200 border-collapse">
          <thead className="border-b border-border bg-white/2">
            <tr>
              <th scope="col" className={`${headCell} w-30`}>
                #
              </th>
              <th scope="col" className={headCell}>
                Cliente
              </th>
              <th scope="col" className={`${headCell} w-40`}>
                Data
              </th>
              <th scope="col" className={`${headCell} w-37.5`}>
                Total
              </th>
              <th scope="col" className={`${headCell} w-50`}>
                Status
              </th>
              <th scope="col" className={`${headCell} w-33.5 text-right`}>
                Envio
              </th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const { number } = order;
              const canShip = order.status === "PAID";
              const shipping = shippingId === order.id;
              return (
                <tr
                  key={order.id}
                  className="border-b border-border last:border-b-0"
                >
                  <td
                    className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                    title={order.id}
                  >
                    #{number}
                  </td>
                  <td
                    className={`${bodyCell} font-sans text-sm font-medium text-fg`}
                  >
                    {order.user?.name ?? "—"}
                  </td>
                  <td
                    className={`${bodyCell} font-sans text-sm font-medium text-muted`}
                  >
                    <time dateTime={order.placedAt}>
                      {formatDate(order.placedAt)}
                    </time>
                  </td>
                  <td
                    className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                  >
                    {formatPrice(order.totalCents)}
                  </td>
                  <td className={bodyCell}>
                    <StatusTag status={orderTagStatus[order.status]} />
                  </td>
                  <td className={`${bodyCell} text-right`}>
                    {/* Um envio por vez: os outros botões esperam o atual terminar. */}
                    <Button
                      size="xs"
                      disabled={!canShip || ship.isPending}
                      aria-busy={shipping || undefined}
                      aria-label={`Despachar pedido #${number}`}
                      className="gap-1.5"
                      onClick={() => ship.mutate(order.id)}
                    >
                      <ButtonIcon size="xs">
                        <Send />
                      </ButtonIcon>
                      {shipping ? "Despachando…" : "Despachar"}
                    </Button>
                  </td>
                </tr>
              );
            })}
            {orders.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  {search
                    ? `Nenhum pedido encontrado para “${search}”.`
                    : "Nenhum pedido ainda."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-4 font-ui text-caption text-muted">
        <div className="flex items-center gap-4">
          <Pagination.Root>
            <Pagination.Previous disabled={!hasPrevious} onClick={previous} />
            <Pagination.Next
              disabled={!nextCursor}
              onClick={() => nextCursor && next(nextCursor)}
            />
          </Pagination.Root>
          <p>
            Página {pageNumber} · {orders.length}{" "}
            {orders.length === 1 ? "pedido" : "pedidos"}
          </p>
        </div>
        <p className="flex items-center gap-2">
          <Info aria-hidden className="size-3.5" />Só pedidos com status Pago
          podem ser despachados
        </p>
      </footer>
    </>
  );
}

/** Mensagem do erro ao despachar, pelo `code` da API. */
function shipErrorMessage(error: unknown, number: number | undefined) {
  const order = number === undefined ? "o pedido" : `o pedido #${number}`;
  if (isApiError(error)) {
    if (error.code === "invalid_order_transition") {
      return `Não foi possível despachar ${order}: ele não está mais Pago. A lista foi atualizada.`;
    }
    if (error.code === "order_version_conflict") {
      return `${order[0]!.toUpperCase()}${order.slice(1)} foi alterado ao mesmo tempo. Tente de novo.`;
    }
    if (error.status === 404) return `Não encontramos ${order}. A lista foi atualizada.`;
    if (error.status === 503) return "O sistema está ocupado agora. Tente de novo em instantes.";
  }
  return `Não foi possível despachar ${order}. Tente de novo.`;
}
