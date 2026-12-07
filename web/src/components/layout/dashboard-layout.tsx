import {
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Outlet } from "react-router";
import { SidebarItem } from "../../shared/ui";
import { useRouterLink } from "./use-router-link";
import { Link } from "react-router";

const sidebarItems: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/admin", label: "Visão geral", icon: LayoutDashboard },
  { to: "/admin/pedidos", label: "Pedidos", icon: ShoppingCart },
  { to: "/admin/produtos", label: "Produtos", icon: Package },
  { to: "/admin/estoque", label: "Estoque", icon: Truck },
  { to: "/admin/clientes", label: "Clientes", icon: Users },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings },
];

function SidebarLink({ to, label, icon: Icon }: (typeof sidebarItems)[number]) {
  const { href, onClick, active } = useRouterLink(to);
  return (
    <SidebarItem.Root
      to={href}
      onClick={onClick}
      active={active}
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
      <Link aria-current="page" className="cursor-pointer" to="/">
        <span className="px-3 pb-7 font-display text-lg font-bold text-fg">
          SHOP LAB
        </span>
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
