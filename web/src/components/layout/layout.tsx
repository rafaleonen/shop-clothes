import { User } from "lucide-react";
import { useState } from "react";
import { Outlet, useMatches, useNavigate, Link } from "react-router";
import { cn } from "../../shared/lib/tv";
import { Button, CartIndicator, NavLink, Select } from "../../shared/ui";
import { useRouterLink } from "./use-router-link";

const navItems = [
  { to: "/catalog", label: "Produtos" },
  { to: "/admin", label: "Painel administrativo", end: false },
  { to: "/orders", label: "Pedidos" },
];

const users = ["Carlos (Admin)", "Maria (Cliente)", "Renato (Cliente)"];

/** Metadado de rota: `handle: { overlayHeader: true }` sobrepõe o header ao conteúdo (ex.: hero). */
export type LayoutRouteHandle = { overlayHeader?: boolean };

function HeaderLink({
  to,
  label,
  end,
}: {
  to: string;
  label: string;
  end?: boolean;
}) {
  const { href, onClick, active } = useRouterLink(to, { end });
  return (
    <NavLink href={href} onClick={onClick} active={active}>
      {label}
    </NavLink>
  );
}

function Header({ overlay }: { overlay: boolean }) {
  const navigate = useNavigate();
  const [selectedUser, setSelectedUser] = useState<string>("");
  const [loggedUser, setLoggedUser] = useState<string | null>(null);

  function handleAuth() {
    if (loggedUser) {
      setLoggedUser(null);
      setSelectedUser("");
      return;
    }
    if (selectedUser) setLoggedUser(selectedUser);
  }

  return (
    <header
      className={cn(
        "flex items-center justify-between border-b border-border px-20 py-7",
        overlay && "absolute inset-x-0 top-0 z-10 border-transparent",
      )}
    >
      <Link aria-current="page" className="cursor-pointer" to="/">
        <span className="font-display text-[22px] font-bold tracking-[1px] text-fg">
          SHOP LAB
        </span>
      </Link>

      <nav aria-label="Principal" className="flex gap-10">
        {navItems.map((item) => (
          <HeaderLink key={item.to} {...item} />
        ))}
      </nav>

      <div className="flex items-center gap-4">
        <CartIndicator count={0} onClick={() => navigate("/cart")} />
        <span aria-hidden className="h-6 w-px bg-white/15" />
        <Select.Root
          value={selectedUser}
          onValueChange={setSelectedUser}
          disabled={loggedUser !== null}
        >
          <Select.Trigger
            icon={<User />}
            aria-label="Usuário"
            className="w-auto py-2.25 pr-3 pl-3"
          >
            <Select.Value placeholder="Selecionar usuário" />
          </Select.Trigger>
          <Select.Content>
            {users.map((name) => (
              <Select.Item key={name} value={name}>
                {name}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Button
          size="sm"
          variant={loggedUser ? "secondary" : "primary"}
          disabled={!loggedUser && !selectedUser}
          onClick={handleAuth}
        >
          {loggedUser ? "Sair" : "Logar"}
        </Button>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="flex items-center justify-between border-t border-border px-20 py-10">
      <span className="font-display text-base font-bold text-fg">SHOP LAB</span>
      <p className="font-ui text-caption text-muted">
        Frete grátis acima de R$ 299 · Troca em 30 dias
      </p>
    </footer>
  );
}

/** Layout da loja: header + conteúdo da rota + footer. */
export function Layout() {
  const overlayHeader = useMatches().some(
    (match) => (match.handle as LayoutRouteHandle | undefined)?.overlayHeader,
  );

  return (
    <div className="relative flex min-h-svh flex-col">
      <Header overlay={overlayHeader} />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
