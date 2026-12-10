/** Identifica uma chave: por usuário e por operação (a mesma chave em outra operação é outra). */
export interface IdempotencyKeyRef {
  readonly userId: string;
  readonly scope: string;
  readonly key: string;
}

/** Uma linha de idempotency_keys: a primeira requisição com a chave, e o que ela criou. */
export interface IdempotencyRecord extends IdempotencyKeyRef {
  /**
   * O que identifica a requisição, montado pelo caso de uso (ex.: `cardLast4=0001`). Mesma chave
   * com outro fingerprint é uso errado da chave (IdempotencyKeyReusedError), não uma repetição.
   * Mantenha curto: para corpos grandes, um hash.
   */
  readonly fingerprint: string;
  /** Id do recurso criado (ex.: o pedido): é o que a repetição devolve. */
  readonly resourceId: string;
  readonly createdAt: Date;
}

/**
 * Idempotency-Key das requisições HTTP. Mesmo princípio da inbox: o registro vai na mesma
 * transação do efeito.
 *
 *   const replay = await idempotencyKeys.find(ref);        // fora da transação: repetição?
 *   if (replay) return devolverORecurso(replay.resourceId);
 *   await uow.run(async ({ idempotencyKeys, ... }) => {
 *     if (!(await idempotencyKeys.register({ ...ref, ... }))) return right("replay"); // corrida
 *     ...efeito...
 *   });
 */
export interface IdempotencyRepository {
  find(ref: IdempotencyKeyRef): Promise<IdempotencyRecord | null>;
  /**
   * `INSERT ... ON CONFLICT DO NOTHING` (**dentro da UnitOfWork do efeito**). true = primeira vez;
   * false = a chave já existe. Se outra transação acabou de inserir a mesma chave e ainda não
   * terminou, o Postgres **espera** por ela: o false só vem depois do commit dela (e, num
   * rollback dela, este insert passa). O conflito não aborta a transação.
   */
  register(record: IdempotencyRecord): Promise<boolean>;
  /**
   * Retenção: apaga até `limit` chaves criadas antes de `cutoff` e devolve quantas. Depois disso
   * a mesma chave vale como nova (a janela em que o cliente repete a requisição acabou).
   */
  deleteCreatedBefore(cutoff: Date, limit: number): Promise<number>;
}
