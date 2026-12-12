import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

/**
 * Configuração de busca textual do Postgres. A consulta precisa usar a MESMA da coluna
 * (migration 0011): `portuguese` nos nomes (radical, sem stopwords), `simple` no SKU.
 */
export type SearchConfig = "portuguese" | "simple";

/**
 * Termo digitado → tsquery de prefixos, com todas as palavras obrigatórias:
 * `"Cami bran"` → `"cami:* & bran:*"` (encontra "Camiseta Branca").
 *
 * Só letras e dígitos viram termos; o resto (`&`, `|`, `!`, `:`, aspas, hífen...) é separador.
 * Assim o texto do usuário nunca é lido como operador do tsquery: nada de erro de sintaxe e
 * nada de injetar `|`. O `to_tsquery` da coluna ainda aplica o radical e tira as stopwords
 * ("de", "com"). `null`: nada pesquisável (ex.: `"--"`) — quem chama não filtra.
 */
export function prefixTsQuery(search: string): string | null {
  const words = search.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (words === null) return null;
  return words.map((word) => `${word}:*`).join(" & ");
}

/**
 * `coluna @@ to_tsquery(config, query)`. A coluna é um tsvector gerado com índice GIN, então
 * a comparação usa o índice. `config` é uma união fechada, segura para `sql.raw`; a `query`
 * vai como parâmetro.
 */
export function matchesTsQuery(column: SQLWrapper, config: SearchConfig, query: string): SQL {
  return sql`${column} @@ to_tsquery(${sql.raw(`'${config}'`)}, ${query})`;
}

/** `"123"` ou `"#123"` → 123 (número do pedido). Outro texto ou fora do inteiro seguro → null. */
export function orderNumberOf(search: string): number | null {
  const match = /^#?(\d{1,15})$/.exec(search.trim());
  return match?.[1] === undefined ? null : Number(match[1]);
}
