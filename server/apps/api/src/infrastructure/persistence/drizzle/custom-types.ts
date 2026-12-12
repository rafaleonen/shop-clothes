import { customType } from "drizzle-orm/pg-core";

/**
 * `tsvector` do Postgres, que o `drizzle-kit pull` não reconhece (gera `unknown(...)` com um
 * TODO). As colunas são geradas pelo banco (`GENERATED ALWAYS AS (to_tsvector(...)) STORED`):
 * nunca são gravadas, e só aparecem nas consultas dentro de `sql` (`@@ to_tsquery(...)`).
 * Depois de um pull, troque `unknown(` por `tsvector(` no schema.ts e importe daqui.
 */
export const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});
