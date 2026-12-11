import {
  LayoutDashboard,
  Package,
  Power,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Link, Navigate, Outlet, useNavigate } from "react-router";
import { useLogout, useSession } from "../../requests/sessions";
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
      <LogoutButton />
    </aside>
  );
}

/** Encerra a sessão do painel e volta para a loja. */
function LogoutButton() {
  const navigate = useNavigate();
  const logout = useLogout("admin");
  return (
    <button
      type="button"
      disabled={logout.isPending}
      // Mesmo se a API falhar, o token local já foi limpo: volta para a loja.
      onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
      className="mt-auto flex w-full cursor-pointer items-center gap-3 rounded px-3 py-2.5 font-sans text-sm font-medium text-muted transition-colors outline-none hover:bg-white/5 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-wait disabled:opacity-60"
    >
      <Power aria-hidden className="size-[18px] shrink-0" />
      {logout.isPending ? "Saindo…" : "Sair"}
    </button>
  );
}

/**
 * Layout do painel administrativo: aside fixo + conteúdo da rota. Só abre com sessão
 * `admin` (restaurada pelo cookie); sem ela, volta para a loja.
 */
export function DashboardLayout() {
  const session = useSession("admin");

  if (session.isPending) {
    return (
      <div
        aria-busy
        aria-label="Carregando painel"
        className="flex min-h-svh items-center justify-center font-ui text-caption text-muted"
      >
        Carregando…
      </div>
    );
  }

  if (!session.data) return <Navigate to="/" replace />;

  return (
    <div className="flex min-h-svh">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col gap-6 px-10 py-8">
        <Outlet />
      </main>
    </div>
  );
}
