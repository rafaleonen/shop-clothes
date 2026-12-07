import { Info, Send } from "lucide-react";
import { useState } from "react";
import { adminOrders } from "../shared/data/admin-orders";
import { formatDate, formatPrice } from "../shared/lib/format";
import { normalizeSearch } from "../shared/lib/text";
import { Button, ButtonIcon, SearchInput, StatusTag } from "../shared/ui";

const headCell =
  "px-0 py-3 text-left font-ui text-label font-semibold text-muted first:pl-6 last:pr-6";
const bodyCell = "py-[13px] first:pl-6 last:pr-6";

export function AdminOrdersPage() {
  const [orders, setOrders] = useState(adminOrders);
  const [query, setQuery] = useState("");

  const term = normalizeSearch(query.trim().replace(/^#/, ""));
  const visibleOrders = term
    ? orders.filter(
        (order) =>
          String(order.number).includes(term) ||
          normalizeSearch(order.customer).includes(term),
      )
    : orders;

  function shipOrder(id: string) {
    setOrders((current) =>
      current.map((order) =>
        order.id === id ? { ...order, status: "enviado" } : order,
      ),
    );
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Pedidos</h1>
          <p className="font-ui text-caption text-muted">
            {orders.length} pedidos · Dados ilustrativos
          </p>
        </div>
        <SearchInput
          placeholder="Buscar pedido ou cliente"
          aria-label="Buscar pedido ou cliente"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </header>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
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
              <th scope="col" className={`${headCell} w-37.5]`}>
                Total
              </th>
              <th scope="col" className={`${headCell} w-50`}>
                Status
              </th>
              <th scope="col" className={`${headCell} w-33.5 text-right`}>
                Enviar
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleOrders.map((order) => {
              const canShip = order.status === "pago";
              return (
                <tr
                  key={order.id}
                  className="border-b border-border last:border-b-0"
                >
                  <td
                    className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                  >
                    #{order.number}
                  </td>
                  <td
                    className={`${bodyCell} font-sans text-sm font-medium text-fg`}
                  >
                    {order.customer}
                  </td>
                  <td
                    className={`${bodyCell} font-sans text-sm font-medium text-muted`}
                  >
                    <time dateTime={order.createdAt}>
                      {formatDate(order.createdAt)}
                    </time>
                  </td>
                  <td
                    className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                  >
                    {formatPrice(order.total)}
                  </td>
                  <td className={bodyCell}>
                    <StatusTag status={order.status} />
                  </td>
                  <td className={`${bodyCell} text-right`}>
                    <Button
                      size="xs"
                      disabled={!canShip}
                      onClick={() => shipOrder(order.id)}
                      aria-label={`Enviar pedido #${order.number}`}
                      className="gap-1.5"
                    >
                      <ButtonIcon size="xs">
                        <Send />
                      </ButtonIcon>
                      Enviar
                    </Button>
                  </td>
                </tr>
              );
            })}
            {visibleOrders.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  Nenhum pedido encontrado para “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-4 font-ui text-caption text-muted">
        <p>
          Mostrando {visibleOrders.length === 0 ? 0 : 1}–{visibleOrders.length}{" "}
          de {orders.length}
        </p>
        <p className="flex items-center gap-2">
          <Info aria-hidden className="size-3.5" />O envio só é liberado para
          pedidos com status Pago
        </p>
      </footer>
    </>
  );
}
