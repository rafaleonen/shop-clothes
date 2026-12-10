import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./drizzle/schema";

export interface DatabaseOptions {
  url: string;
}

/**
 * Cria o pool do `pg` (node-postgres) e a instância do Drizzle. Não há instância global: quem
 * chama é o composition-root (uma vez por processo) ou os testes (uma por container do
 * Testcontainers).
 *
 * Driver `pg` (e não postgres.js) por causa da observabilidade: o `pg` tem instrumentação
 * oficial do OpenTelemetry (`@opentelemetry/instrumentation-pg`), que gera um span por query e
 * as métricas do pool. Ver infrastructure/telemetry/README.md.
 */
export function createDatabase({ url }: DatabaseOptions) {
  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool, schema });

  return {
    db,
    /** Falha no boot se o Postgres estiver fora do ar (o pool só conecta na primeira query). */
    ping: async (): Promise<void> => {
      await pool.query("SELECT 1");
    },
    /** Espera as queries em andamento e fecha as conexões do pool. */
    close: (): Promise<void> => pool.end(),
  };
}

export type Database = ReturnType<typeof createDatabase>["db"];

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Repositórios recebem o db ou uma transação aberta (UnitOfWork). */
export type DB = Database | Transaction;
