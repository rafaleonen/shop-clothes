/**
 * Apaga até `limit` linhas que atendem `matches`, como os `DELETE ... LIMIT` em lote dos
 * repositórios Drizzle, e devolve quantas apagou. Ordem: a de inserção do Map.
 */
export function deleteWhere<T>(rows: Map<string, T>, limit: number, matches: (row: T) => boolean): number {
  let deleted = 0;
  for (const [key, row] of rows) {
    if (deleted >= limit) break;
    if (!matches(row)) continue;
    rows.delete(key);
    deleted++;
  }
  return deleted;
}
