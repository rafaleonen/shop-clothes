import type { CursorPage } from "@/core/pagination";
import { encodeCursor } from "@/presentation/pagination/cursor";

/** Página do domínio → JSON: apresenta os itens e torna o cursor opaco para o cliente. */
export function presentPage<T, C, U>(
  page: CursorPage<T, C>,
  pageSize: number,
  present: (item: T) => U,
) {
  return {
    items: page.items.map(present),
    pageSize,
    nextCursor: page.nextCursor === null ? null : encodeCursor(page.nextCursor),
  };
}
