import { OrderDetailsCard } from "../components/order-details";
import { orders } from "../shared/data/orders";

export function OrdersPage() {
  return (
    <section className="mx-auto flex w-full max-w-360 flex-col gap-4 px-6 pt-18 pb-30 md:px-20 xl:px-60">
      <header className="flex flex-col gap-2.5 pb-5">
        <p className="font-ui text-eyebrow text-accent uppercase">Minha conta</p>
        <h1 className="font-display text-h1 text-fg">Meus pedidos</h1>
      </header>

      <ul className="flex flex-col gap-4">
        {orders.map((order, index) => (
          <li key={order.id}>
            <OrderDetailsCard order={order} defaultExpanded={index === 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}
