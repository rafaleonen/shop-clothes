import { User } from "lucide-react";
import { useState } from "react";
import { Link, Outlet, useMatches, useNavigate } from "react-router";
import { useCart } from "../../requests/cart";
import { useLogin, useLogout, useSession } from "../../requests/sessions";
import { DEV_PASSWORD, devUsers, type DevUser } from "../../shared/data/dev-users";
import { cn } from "../../shared/lib/tv";
import { Button, CartIndicator, NavLink, Select } from "../../shared/ui";
import { useRouterLink } from "./use-router-link";

type NavItem = {
  to: string;
  label: string;
  end?: boolean;
  /** `admin`: só para admin; `customer`: escondido para admin; sem valor: todos. */
  visibleTo?: "admin" | "customer";
};

const navItems: NavItem[] = [
  { to: "/catalog", label: "Produtos" },
  { to: "/admin", label: "Painel administrativo", end: false, visibleTo: "admin" },
  { to: "/orders", label: "Pedidos", visibleTo: "customer" },
];

/** Metadado de rota: `handle: { overlayHeader: true }` sobrepõe o header ao conteúdo (ex.: hero). */
export type LayoutRouteHandle = { overlayHeader?: boolean };

function HeaderLink({ to, label, end }: NavItem) {
  const { href, onClick, active } = useRouterLink(to, { end });
  return (
    <NavLink href={href} onClick={onClick} active={active}>
      {label}
    </NavLink>
  );
}

/** Carrinho do header com a quantidade de produtos do usuário logado na loja. */
function HeaderCart({ loggedIn }: { loggedIn: boolean }) {
  const navigate = useNavigate();
  const cart = useCart({ enabled: loggedIn });
  const count = loggedIn ? (cart.data?.totalQuantity ?? 0) : 0;
  return <CartIndicator count={count} onClick={() => navigate("/cart")} />;
}

function Header({ overlay }: { overlay: boolean }) {
  const navigate = useNavigate();
  const storeSession = useSession("store");
  const adminSession = useSession("admin");
  const storeLogin = useLogin("store");
  const adminLogin = useLogin("admin");
  const storeLogout = useLogout("store");
  const adminLogout = useLogout("admin");
  const [selectedEmail, setSelectedEmail] = useState("");

  // Admin entra no painel (sessão `admin`); quem tem as duas sessões aparece como admin.
  const loggedUser = adminSession.data ?? storeSession.data ?? null;
  // Papel ADMIN numa sessão da loja (ex.: cookie antigo) também conta como admin.
  const isAdmin = Boolean(adminSession.data) || storeSession.data?.role === "ADMIN";
  const loginError = storeLogin.isError || adminLogin.isError;

  // Quem entrou por fora da lista (ex.: cadastro) também aparece no select.
  const userOptions: DevUser[] =
    loggedUser && !devUsers.some((user) => user.email === loggedUser.email)
      ? [
          ...devUsers,
          {
            name: loggedUser.name,
            email: loggedUser.email,
            role: isAdmin ? "Admin" : "Cliente",
            audience: adminSession.data ? "admin" : "store",
          },
        ]
      : devUsers;
  const busy =
    storeSession.isPending ||
    adminSession.isPending ||
    storeLogin.isPending ||
    adminLogin.isPending ||
    storeLogout.isPending ||
    adminLogout.isPending;

  function handleAuth() {
    if (loggedUser) {
      const done = () => setSelectedEmail("");
      if (adminSession.data) adminLogout.mutate(undefined, { onSettled: done });
      if (storeSession.data) storeLogout.mutate(undefined, { onSettled: done });
      return;
    }
    const user = devUsers.find((option) => option.email === selectedEmail);
    if (!user) return;
    const input = { email: user.email, password: DEV_PASSWORD };
    if (user.audience === "admin") {
      adminLogin.mutate(input, { onSuccess: () => navigate("/admin") });
    } else {
      storeLogin.mutate(input);
    }
  }

  return (
    <header
      className={cn(
        "flex items-center justify-between border-b border-border px-20 py-7",
        overlay && "absolute inset-x-0 top-0 z-10 border-transparent",
      )}
    >
      <Link
        to="/"
        className="font-display text-[22px] font-bold tracking-[1px] text-fg outline-none focus-visible:underline"
      >
        SHOP LAB
      </Link>

      <nav aria-label="Principal" className="flex gap-10">
        {navItems
          .filter(
            ({ visibleTo }) =>
              !visibleTo || (visibleTo === "admin") === isAdmin,
          )
          .map((item) => (
            <HeaderLink key={item.to} {...item} />
          ))}
      </nav>

      <div className="flex items-center gap-4">
        {!isAdmin && (
          <>
            <HeaderCart loggedIn={Boolean(storeSession.data)} />
            <span aria-hidden className="h-6 w-px bg-white/15" />
          </>
        )}
        {loginError && (
          <span role="alert" className="font-ui text-xs text-falhou">
            Não foi possível entrar
          </span>
        )}
        <Select.Root
          value={loggedUser?.email ?? selectedEmail}
          onValueChange={(email) => {
            setSelectedEmail(email);
            storeLogin.reset();
            adminLogin.reset();
          }}
          disabled={loggedUser !== null || busy}
        >
          <Select.Trigger
            icon={<User />}
            aria-label="Usuário"
            className="w-auto py-2.25 pr-3 pl-3"
          >
            <Select.Value placeholder="Selecionar usuário" />
          </Select.Trigger>
          <Select.Content>
            {userOptions.map(({ name, email, role }) => (
              <Select.Item key={email} value={email}>
                {name} ({role})
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Button
          size="sm"
          variant={loggedUser ? "secondary" : "primary"}
          disabled={busy || (!loggedUser && !selectedEmail)}
          onClick={handleAuth}
        >
          {storeLogin.isPending || adminLogin.isPending
            ? "Entrando…"
            : loggedUser
              ? "Sair"
              : "Logar"}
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
