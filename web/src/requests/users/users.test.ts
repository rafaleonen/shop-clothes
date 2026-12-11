import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { setAccessToken } from "../../shared/api";
import { ids, makePage, makeUser } from "../../test/fixtures";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import { useUpdateMe, useUserByEmail, useUsers, useUsersPage } from "./users.hooks";
import { usersKeys } from "./users.keys";

describe("users", () => {
  it("useUpdateMe grava o perfil e invalida o cache do painel, mas não o próprio me", async () => {
    server.use(http.patch(api("/users/me"), () => HttpResponse.json(makeUser({ name: "Maria Silva" }))));
    const { result, queryClient } = renderQueryHook(() => useUpdateMe());
    queryClient.setQueryData(usersKeys.me(), makeUser());
    queryClient.setQueryData(usersKeys.detail(ids.user), makeUser());
    queryClient.setQueryData(usersKeys.byEmail("maria@shop.local"), makeUser());

    await act(() => result.current.mutateAsync({ name: "Maria Silva" }));

    expect(queryClient.getQueryData(usersKeys.me())).toMatchObject({ name: "Maria Silva" });
    expect(queryClient.getQueryState(usersKeys.me())?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(usersKeys.detail(ids.user))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(usersKeys.byEmail("maria@shop.local"))?.isInvalidated).toBe(true);
  });

  it("useUserByEmail normaliza o e-mail e não busca vazio", async () => {
    let email: string | null = null;
    server.use(
      http.get(api("/users/by-email"), ({ request }) => {
        email = new URL(request.url).searchParams.get("email");
        return HttpResponse.json(makeUser());
      }),
    );
    const empty = renderQueryHook(() => useUserByEmail("   "));
    expect(empty.result.current.fetchStatus).toBe("idle");

    const { result } = renderQueryHook(() => useUserByEmail(" Maria@Shop.Local "));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(email).toBe("maria@shop.local");
  });

  it("useUsers usa o token admin e pagina pelo cursor", async () => {
    const auths: (string | null)[] = [];
    server.use(
      http.get(api("/users"), ({ request }) => {
        auths.push(request.headers.get("Authorization"));
        const cursor = new URL(request.url).searchParams.get("cursor");
        return HttpResponse.json(cursor ? makePage([makeUser({ id: ids.product })]) : makePage([makeUser()], "c2"));
      }),
    );
    setAccessToken("admin", "token-admin");
    const { result } = renderQueryHook(() => useUsers());
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(auths).toEqual(["Bearer token-admin", "Bearer token-admin"]);
  });
});

describe("useUsersPage", () => {
  it("manda filtros, busca e cursor com o token admin", async () => {
    let query: URLSearchParams | null = null;
    let auth: string | null = null;
    server.use(
      http.get(api("/users"), ({ request }) => {
        query = new URL(request.url).searchParams;
        auth = request.headers.get("Authorization");
        return HttpResponse.json(makePage([makeUser()], "c3"));
      }),
    );
    setAccessToken("admin", "token-admin");

    const { result } = renderQueryHook(() =>
      useUsersPage({ role: "CUSTOMER", pageSize: 10, search: "ana", cursor: "c2" }),
    );

    await waitFor(() => expect(result.current.data?.nextCursor).toBe("c3"));
    expect(auth).toBe("Bearer token-admin");
    expect(Object.fromEntries(query!)).toEqual({ role: "CUSTOMER", pageSize: "10", search: "ana", cursor: "c2" });
  });

  it("sem busca nem cursor, não manda os parâmetros", async () => {
    let query: URLSearchParams | null = null;
    server.use(
      http.get(api("/users"), ({ request }) => {
        query = new URL(request.url).searchParams;
        return HttpResponse.json(makePage([]));
      }),
    );

    const { result } = renderQueryHook(() => useUsersPage({ role: "CUSTOMER", search: undefined }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(Object.fromEntries(query!)).toEqual({ role: "CUSTOMER" });
  });

  it("trocar de página mantém a anterior na tela até a nova chegar", async () => {
    let release: (() => void) | null = null;
    server.use(
      http.get(api("/users"), async ({ request }) => {
        if (!new URL(request.url).searchParams.has("cursor")) {
          return HttpResponse.json(makePage([makeUser({ name: "Ana" })], "c2"));
        }
        // Segura a página 2 até o teste liberar.
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json(makePage([makeUser({ id: ids.product, name: "Bruno" })]));
      }),
    );
    const props: { cursor?: string } = {};
    const { result, rerender } = renderQueryHook(() => useUsersPage(props));
    await waitFor(() => expect(result.current.data?.items[0]?.name).toBe("Ana"));

    props.cursor = "c2";
    rerender();

    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.items[0]?.name).toBe("Ana");
    await waitFor(() => expect(release).not.toBeNull());
    release!();
    await waitFor(() => expect(result.current.data?.items[0]?.name).toBe("Bruno"));
    expect(result.current.isPlaceholderData).toBe(false);
  });
});
