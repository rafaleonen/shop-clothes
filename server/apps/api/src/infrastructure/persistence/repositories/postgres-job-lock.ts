import { sql } from "drizzle-orm";
import type { JobLock } from "@/application/ports/job-lock";
import type { DB } from "../client";

/**
 * Advisory lock do Postgres no escopo da transação (`pg_try_advisory_xact_lock`): não trava
 * linha nenhuma, só um número; o nome do job vira o número com `hashtext`. "try": não espera
 * (nem conta para o `lock_timeout`). Liberado no fim da transação.
 */
export class PostgresJobLock implements JobLock {
  constructor(private readonly db: DB) {}

  async tryAcquire(job: string): Promise<boolean> {
    const { rows } = await this.db.execute<{ acquired: boolean }>(
      sql`SELECT pg_try_advisory_xact_lock(hashtext(${job})) AS acquired`,
    );
    return rows[0]?.acquired === true;
  }
}
