import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import { sql } from "drizzle-orm";
import {
  createDatabase,
  type Database,
} from "@/infrastructure/persistence/client";

/** Mesma imagem do infra/compose.base.yml. */
const POSTGRES_IMAGE = "postgres:17";

/** contracts/db/migrations, a partir de server-node/apps/api/test/helpers. */
const MIGRATIONS_DIR = join(
  import.meta.dirname,
  "../../../../../contracts/db/migrations",
);

/** Separador do tern: acima aplica, abaixo desfaz. */
const TERN_SEPARATOR = "---- create above / drop below ----";

export interface TestDatabase {
  db: Database;
  /** URL do container, para abrir outro pool (ex.: com `lockTimeoutMs`). */
  url: string;
  /** Apaga os dados de todas as tabelas (o schema fica). Use no beforeEach. */
  truncate(): Promise<void>;
  /** Fecha as conexões e para o container. Use no afterAll. */
  stop(): Promise<void>;
}

/**
 * Sobe um Postgres no Testcontainers e aplica as migrations do tern (só o bloco "create above"),
 * na ordem do nome do arquivo, como o container `migrate` faz.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    POSTGRES_IMAGE,
  ).start();
  const database = createDatabase({ url: container.getConnectionUri() });

  for (const migration of await readMigrations()) {
    await database.db.execute(sql.raw(migration));
  }

  return {
    db: database.db,
    url: container.getConnectionUri(),
    truncate: async () => {
      const { rows } = await database.db.execute<{ tablename: string }>(
        sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
      );
      const tables = rows.map((row) => `"${row.tablename}"`).join(", ");
      if (tables) {
        await database.db.execute(
          sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`),
        );
      }
    },
    stop: async () => {
      await database.close();
      await container.stop();
    },
  };
}

async function readMigrations(): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  return Promise.all(
    files.map(async (file) => {
      const content = await readFile(join(MIGRATIONS_DIR, file), "utf8");
      const [up] = content.split(TERN_SEPARATOR);
      if (up === undefined || up.trim() === "") {
        throw new Error(`Migration sem bloco de criação: ${file}`);
      }
      return up;
    }),
  );
}
