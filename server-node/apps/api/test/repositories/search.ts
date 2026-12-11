/**
 * A busca textual dos repositórios em memória, imitando o `to_tsquery` de prefixos do Postgres
 * (`helpers/full-text-search.ts`): toda palavra do termo precisa ser o começo de alguma palavra
 * do campo, sem diferenciar maiúsculas. Aproximação: não há radical ("camisetas" não encontra
 * "camiseta" aqui, mas encontra no Postgres) nem stopwords. Teste radical e stopwords nos
 * `*.int.spec.ts` do adaptador Drizzle.
 */
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Termo sem nada pesquisável (`""`, `"--"`): não filtra, como no Drizzle. */
export const isSearchable = (search: string | undefined): search is string =>
  search !== undefined && words(search).length > 0;

export function matchesSearch(search: string, field: string): boolean {
  const fieldWords = words(field);
  return words(search).every((term) => fieldWords.some((word) => word.startsWith(term)));
}
