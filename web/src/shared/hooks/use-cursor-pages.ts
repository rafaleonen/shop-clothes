import { useState } from "react";

/**
 * Paginação anterior/próxima sobre uma API por cursor (sem total). Guarda os cursores
 * das páginas visitadas; o último é o da página atual (`undefined` = primeira).
 * Para voltar à primeira página quando um filtro muda, remonte o componente (`key`).
 */
export function useCursorPages() {
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  return {
    cursor: cursors[cursors.length - 1],
    pageNumber: cursors.length,
    hasPrevious: cursors.length > 1,
    previous: () => setCursors((current) => current.slice(0, -1)),
    next: (nextCursor: string) =>
      setCursors((current) => [...current, nextCursor]),
  };
}
