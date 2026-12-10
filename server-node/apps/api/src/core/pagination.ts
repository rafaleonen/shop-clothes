/**
 * Paginação por cursor (keyset): a próxima página começa logo depois da chave de ordenação do
 * último item da anterior (`WHERE (nome, id) > (:nome, :id)`), em vez de pular N linhas.
 * O custo não cresce com a profundidade e uma escrita entre duas páginas não repete nem pula
 * itens (o OFFSET repetiria). Em troca, não há "ir para a página 7" nem total.
 *
 * O cursor aqui é a chave tipada de cada listagem (ex.: `{ name, id }`); transformá-la em texto
 * opaco para o cliente é papel do HTTP.
 */

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;

/**
 * Página pedida. Quem cria valida (o schema da rota): `pageSize` inteiro entre 1 e
 * `MAX_PAGE_SIZE`. O repositório confia nisso.
 */
export interface CursorPageRequest<C> {
  /** Chave do último item da página anterior; ausente = primeira página. */
  readonly after?: C;
  readonly pageSize: number;
}

export interface CursorPage<T, C> {
  readonly items: readonly T[];
  /** Chave do último item, para pedir a próxima página; null = esta é a última. */
  readonly nextCursor: C | null;
}

/**
 * Monta a página a partir de até `pageSize + 1` itens já ordenados: o item a mais só existe se
 * houver próxima página (e não é devolvido). Assim não é preciso um COUNT.
 */
export function cursorPageOf<T, C>(
  fetched: readonly T[],
  pageSize: number,
  keyOf: (item: T) => C,
): CursorPage<T, C> {
  const items = fetched.slice(0, pageSize);
  const last = items.at(-1);
  const hasMore = fetched.length > pageSize;
  return { items, nextCursor: hasMore && last !== undefined ? keyOf(last) : null };
}

/** Converte os itens mantendo o cursor (ex.: entidade → JSON no controller). */
export function mapCursorPage<T, U, C>(
  page: CursorPage<T, C>,
  fn: (item: T) => U,
): CursorPage<U, C> {
  return { items: page.items.map(fn), nextCursor: page.nextCursor };
}

/**
 * Pagina em memória uma lista já filtrada e ordenada (repositórios em memória, testes).
 * `compare` é a mesma ordenação da lista aplicada às chaves: entram os itens depois de `after`.
 */
export function paginateAfter<T, C>(
  sorted: readonly T[],
  { after, pageSize }: CursorPageRequest<C>,
  keyOf: (item: T) => C,
  compare: (a: C, b: C) => number,
): CursorPage<T, C> {
  const rest = after === undefined ? sorted : sorted.filter((item) => compare(keyOf(item), after) > 0);
  return cursorPageOf(rest.slice(0, pageSize + 1), pageSize, keyOf);
}
