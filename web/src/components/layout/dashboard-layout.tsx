import {
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Link, Outlet } from "react-router";
import { SidebarItem } from "../../shared/ui";
import { useRouterLink } from "./use-router-link";

type SidebarEntry = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Rota ainda sem design definido. */
  disabled?: boolean;
};

const sidebarItems: SidebarEntry[] = [
  { to: "/admin", label: "Visão geral", icon: LayoutDashboard },
  { to: "/admin/orders", label: "Pedidos", icon: ShoppingCart },
  { to: "/admin/products", label: "Produtos", icon: Package },
  { to: "/admin/stock", label: "Estoque", icon: Truck },
  { to: "/admin/customers", label: "Clientes", icon: Users },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings, disabled: true },
];

function SidebarLink({ to, label, icon: Icon, disabled }: SidebarEntry) {
  // "Visão geral" (/admin) só fica ativo na própria rota; as seções também nas subrotas.
  const { href, onClick, active } = useRouterLink(to, { end: to === "/admin" });
  return (
    <SidebarItem.Root
      href={href}
      onClick={onClick}
      active={active}
      disabled={disabled}
      title={disabled ? "Em breve" : undefined}
      className="w-full"
    >
      <SidebarItem.Icon>
        <Icon />
      </SidebarItem.Icon>
      <SidebarItem.Label>{label}</SidebarItem.Label>
    </SidebarItem.Root>
  );
}

function Sidebar() {
  return (
    <aside className="sticky top-0 flex h-svh w-60 shrink-0 flex-col gap-1.5 border-r border-border px-4 py-7">
      <Link
        to="/"
        className="self-start px-3 pb-7 font-display text-lg font-bold text-fg outline-none focus-visible:underline"
      >
        SHOP LAB
      </Link>
      <nav aria-label="Painel administrativo" className="flex flex-col gap-1.5">
        {sidebarItems.map((item) => (
          <SidebarLink key={item.to} {...item} />
        ))}
      </nav>
    </aside>
  );
}

/** Layout do painel administrativo: aside fixo + conteúdo da rota. */
export function DashboardLayout() {
  return (
    <div className="flex min-h-svh">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col gap-6 px-10 py-8">
        <Outlet />
      </main>
    </div>
  );
}
