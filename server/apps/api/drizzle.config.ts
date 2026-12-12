import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  out: "./src/infrastructure/persistence/drizzle",
  dbCredentials: {
    url: "postgres://app:app@localhost:5432/shop",
  },
  schemaFilter: ["public"],
  // tern guarda as versões aplicadas em `schema_version`; isso não é nosso schema
  tablesFilter: ["!schema_version"],
  introspect: { casing: "camel" }, // card_last_4 -> cardLast4 no TS
});
