import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./drizzle/schema";

export interface DatabaseOptions {
  url: string;
}

/**
 * Cria o cliente postgres.js e a instância do Drizzle. Não há instância global: quem chama é o
 * composition-root (uma vez por processo) ou os testes (uma por container do Testcontainers).
 */
export function createDatabase({ url }: DatabaseOptions) {
  const client = postgres(url);
  const db = drizzle({ client, schema });

  return {
    db,
    /** Falha no boot se o Postgres estiver fora do ar (o postgres.js só conecta na primeira query). */
    ping: async (): Promise<void> => {
      await client`SELECT 1`;
    },
    /** Espera as queries em andamento e fecha as conexões. */
    close: (): Promise<void> => client.end(),
  };
}

export type Database = ReturnType<typeof createDatabase>["db"];

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Repositórios recebem o db ou uma transação aberta (UnitOfWork). */
export type DB = Database | Transaction;
