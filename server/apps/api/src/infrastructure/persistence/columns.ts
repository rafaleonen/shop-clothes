import { getTableColumns } from "drizzle-orm";
import { categories, products, users } from "./drizzle/schema";

/*
 * Colunas de leitura das tabelas com busca textual, sem os vetores (`*_search`, tsvector
 * gerado pelo banco, migration 0011). Os vetores só servem ao WHERE (`@@ to_tsquery(...)`):
 * trazê-los em todo SELECT seria transferir à toa uma cópia processada do nome. Use no lugar
 * do `select()` sem argumentos: `db.select(productColumns).from(products)`.
 */

const { nameSearch: _productName, skuSearch: _productSku, ...productColumns } =
  getTableColumns(products);
const { nameSearch: _categoryName, ...categoryColumns } = getTableColumns(categories);
const { nameSearch: _userName, ...userColumns } = getTableColumns(users);

export { categoryColumns, productColumns, userColumns };
