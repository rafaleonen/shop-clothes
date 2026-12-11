import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ids, makeCategory } from "../../test/fixtures";
import { renderQueryHook } from "../../test/render";
import { api, server } from "../../test/server";
import { useCategories, useDeleteCategory, useUpdateCategory } from "./categories.hooks";
import { categoriesKeys } from "./categories.keys";

describe("categories", () => {
  it("useCategories manda o filtro parentId", async () => {
    let parentId: string | null = null;
    server.use(
      http.get(api("/categories"), ({ request }) => {
        parentId = new URL(request.url).searchParams.get("parentId");
        return HttpResponse.json([makeCategory()]);
      }),
    );
    const { result } = renderQueryHook(() => useCategories({ parentId: ids.category2 }));

    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(parentId).toBe(ids.category2);
  });

  it("alterar grava o detalhe e invalida listas e slugs", async () => {
    server.use(
      http.patch(api("/categories/:id"), () => HttpResponse.json(makeCategory({ name: "Calçados" }))),
    );
    const { result, queryClient } = renderQueryHook(() => useUpdateCategory());
    queryClient.setQueryData(categoriesKeys.list({}), [makeCategory()]);
    queryClient.setQueryData(categoriesKeys.bySlug("tenis"), makeCategory());

    await act(() => result.current.mutateAsync({ id: ids.category, input: { name: "Calçados" } }));

    expect(queryClient.getQueryData(categoriesKeys.detail(ids.category))).toMatchObject({ name: "Calçados" });
    expect(queryClient.getQueryState(categoriesKeys.list({}))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(categoriesKeys.bySlug("tenis"))?.isInvalidated).toBe(true);
  });

  it("excluir remove o detalhe do cache", async () => {
    server.use(http.delete(api("/categories/:id"), () => new HttpResponse(null, { status: 204 })));
    const { result, queryClient } = renderQueryHook(() => useDeleteCategory());
    queryClient.setQueryData(categoriesKeys.detail(ids.category), makeCategory());

    await act(() => result.current.mutateAsync(ids.category));

    expect(queryClient.getQueryState(categoriesKeys.detail(ids.category))).toBeUndefined();
  });
});
