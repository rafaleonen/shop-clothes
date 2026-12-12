/**
 * Exclusão mútua entre réplicas para rotinas periódicas (ex.: a limpeza por retenção): só uma
 * executa por vez, sem coordenador externo.
 *
 * O lock é **da transação**: vale até o commit/rollback da UnitOfWork em que foi pego, e sai
 * sozinho (sem `release`, e sem ficar preso se o processo morrer). Use dentro do `run`.
 */
export interface JobLock {
  /** Tenta pegar o lock de `job` sem esperar: true = é seu; false = outra réplica está com ele. */
  tryAcquire(job: string): Promise<boolean>;
}
