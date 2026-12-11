import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { getAccessToken } from "../../shared/api";
import { adminSession } from "../../test/handlers";
import { renderRoutes } from "../../test/render";
import { api, server } from "../../test/server";
import { DashboardLayout } from "./dashboard-layout";

const carlos = { name: "Carlos", email: "carlos@shop.local", role: "ADMIN" } as const;

function renderDashboard() {
  return renderRoutes(
    [
      { path: "/", element: <p>Loja</p> },
      {
        path: "/admin",
        element: <DashboardLayout />,
        children: [{ index: true, element: <p>Visão geral do painel</p> }],
      },
    ],
    "/admin",
  );
}

describe("DashboardLayout", () => {
  it("sem sessão admin volta para a loja", async () => {
    server.use(adminSession.loggedOut());
    const { router } = renderDashboard();

    expect(await screen.findByText("Loja")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("com sessão admin mostra o painel", async () => {
    server.use(adminSession.loggedIn(carlos));
    renderDashboard();

    expect(screen.getByLabelText("Carregando painel")).toBeInTheDocument();
    expect(await screen.findByText("Visão geral do painel")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Painel administrativo" })).toBeInTheDocument();
  });

  it("Sair, no fim do aside, encerra a sessão admin e vai para /", async () => {
    let deleted = false;
    server.use(
      adminSession.loggedIn(carlos, "token-admin"),
      http.delete(api("/sessions/admin"), () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderDashboard();

    const logout = await screen.findByRole("button", { name: "Sair" });
    // Último elemento do aside, depois da navegação.
    expect(logout.closest("aside")?.lastElementChild).toBe(logout);
    await user.click(logout);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(deleted).toBe(true);
    expect(getAccessToken("admin")).toBeNull();
  });

  it("Sair volta para / mesmo se a API falhar", async () => {
    server.use(
      adminSession.loggedIn(carlos, "token-admin"),
      http.delete(api("/sessions/admin"), () => HttpResponse.error()),
    );
    const user = userEvent.setup();
    const { router } = renderDashboard();

    await user.click(await screen.findByRole("button", { name: "Sair" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(getAccessToken("admin")).toBeNull();
  });
});
