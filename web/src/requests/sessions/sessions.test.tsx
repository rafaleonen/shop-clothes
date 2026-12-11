import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { getAccessToken, refreshSession, setAccessToken } from "../../shared/api";
import { makeSession } from "../../test/fixtures";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import { useLogin, useLogout, useSession, useSignup } from "./sessions.hooks";
import { sessionsKeys } from "./sessions.keys";

const refreshRefused = () =>
  http.post(api("/sessions/store/refresh"), () =>
    HttpResponse.json({ code: "invalid_refresh_token", message: "x" }, { status: 401 }),
  );

describe("useSession", () => {
  it("restaura a sessão pelo cookie (refresh) e guarda o token", async () => {
    server.use(
      http.post(api("/sessions/store/refresh"), () =>
        HttpResponse.json(makeSession({ name: "Ana" }, "restaurado")),
      ),
    );

    const { result } = renderQueryHook(() => useSession("store"));

    await waitFor(() => expect(result.current.data?.name).toBe("Ana"));
    expect(getAccessToken("store")).toBe("restaurado");
  });

  it("sem cookie, fica null sem apagar o resto do cache", async () => {
    server.use(refreshRefused());
    const { result, queryClient } = renderQueryHook(() => useSession("store"));
    queryClient.setQueryData(["products", "detail", "p1"], { name: "Tênis" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toBeNull();
    expect(queryClient.getQueryData(["products", "detail", "p1"])).toEqual({ name: "Tênis" });
  });

  it("sessão expirada no meio do uso desloga e zera o cache do usuário", async () => {
    server.use(
      http.post(api("/sessions/store/refresh"), () => HttpResponse.json(makeSession())),
    );
    const { result, queryClient } = renderQueryHook(() => useSession("store"));
    await waitFor(() => expect(result.current.data).not.toBeNull());
    queryClient.setQueryData(["cart"], { items: [], totalQuantity: 3 });

    server.use(refreshRefused());
    await act(() => refreshSession("store"));

    await waitFor(() => expect(result.current.data).toBeNull());
    expect(queryClient.getQueryData(["cart"])).toBeUndefined();
  });
});

describe("useLogin", () => {
  it("envia e-mail e senha, guarda o token e grava o usuário da audience", async () => {
    let body: unknown;
    server.use(
      http.post(api("/sessions/admin"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeSession({ name: "Carlos", role: "ADMIN" }, "token-admin"));
      }),
    );
    const { result, queryClient } = renderQueryHook(() => useLogin("admin"));
    queryClient.setQueryData(["users", "me"], { name: "anterior" });

    await act(() => result.current.mutateAsync({ email: "carlos@shop.local", password: "senha123" }));

    expect(body).toEqual({ email: "carlos@shop.local", password: "senha123" });
    expect(getAccessToken("admin")).toBe("token-admin");
    expect(queryClient.getQueryData(sessionsKeys.current("admin"))).toMatchObject({ name: "Carlos" });
    // Dados do usuário anterior não sobrevivem à troca.
    expect(queryClient.getQueryData(["users", "me"])).toBeUndefined();
  });

  it("credenciais inválidas: erro e nenhum token", async () => {
    server.use(
      http.post(api("/sessions/store"), () =>
        HttpResponse.json(
          { code: "invalid_credentials", message: "E-mail ou senha inválidos" },
          { status: 401 },
        ),
      ),
    );
    const { result } = renderQueryHook(() => useLogin("store"));

    await act(async () => {
      await result.current.mutateAsync({ email: "x@y.z", password: "errada" }).catch(() => {});
    });

    await waitFor(() =>
      expect(result.current.error).toMatchObject({ status: 401, code: "invalid_credentials" }),
    );
    expect(getAccessToken("store")).toBeNull();
  });
});

describe("useSignup", () => {
  it("cadastra e já entra na loja", async () => {
    server.use(
      http.post(api("/sessions/signup"), () =>
        HttpResponse.json(makeSession({ name: "Nova" }, "token-signup"), { status: 201 }),
      ),
    );
    const { result, queryClient } = renderQueryHook(() => useSignup());

    await act(() =>
      result.current.mutateAsync({
        name: "Nova",
        email: "nova@shop.local",
        password: "senha123",
        passwordConfirm: "senha123",
      }),
    );

    expect(getAccessToken("store")).toBe("token-signup");
    expect(queryClient.getQueryData(sessionsKeys.current("store"))).toMatchObject({ name: "Nova" });
  });
});

describe("useLogout", () => {
  it("encerra a sessão, limpa o token e grava null", async () => {
    let deleted = false;
    server.use(
      http.delete(api("/sessions/store"), () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    setAccessToken("store", "token-1");
    const { result, queryClient } = renderQueryHook(() => useLogout("store"));
    queryClient.setQueryData(sessionsKeys.current("store"), makeSession().user);

    await act(() => result.current.mutateAsync());

    expect(deleted).toBe(true);
    expect(getAccessToken("store")).toBeNull();
    expect(queryClient.getQueryData(sessionsKeys.current("store"))).toBeNull();
  });

  it("desloga na tela mesmo se a API falhar", async () => {
    server.use(http.delete(api("/sessions/store"), () => HttpResponse.error()));
    setAccessToken("store", "token-1");
    const { result, queryClient } = renderQueryHook(() => useLogout("store"));
    queryClient.setQueryData(sessionsKeys.current("store"), makeSession().user);

    await act(async () => {
      await result.current.mutateAsync().catch(() => {});
    });

    expect(getAccessToken("store")).toBeNull();
    expect(queryClient.getQueryData(sessionsKeys.current("store"))).toBeNull();
  });
});
