import type { JobLock } from "@/application/ports/job-lock";

/**
 * JobLock em memória: sempre consegue, a não ser para os jobs em `heldElsewhere` (simula outra
 * réplica com o lock). Registra as tentativas em `attempts`. O escopo de transação do Postgres
 * (soltar no commit) é testado no `postgres-job-lock.int.spec.ts`.
 */
export class InMemoryJobLock implements JobLock {
  readonly heldElsewhere = new Set<string>();
  readonly attempts: string[] = [];

  tryAcquire(job: string): Promise<boolean> {
    this.attempts.push(job);
    return Promise.resolve(!this.heldElsewhere.has(job));
  }
}
