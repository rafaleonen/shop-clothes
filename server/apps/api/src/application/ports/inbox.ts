/** Uma linha de inbox_messages: a mensagem `messageId` já foi processada por `consumer`. */
export interface InboxMessage {
  /** messageId da mensagem do RabbitMQ (= eventId do evento). */
  readonly messageId: string;
  /** Nome do consumer (ex.: a fila, "api.stock-release"): cada consumer processa a mesma mensagem uma vez. */
  readonly consumer: string;
  readonly processedAt: Date;
}

/**
 * Inbox pattern: idempotência dos consumers que escrevem no banco.
 *
 *   const result = await uow.run(async ({ inbox, orders }) => {
 *     const isNew = await inbox.register({ messageId, consumer, processedAt: now });
 *     if (!isNew) return right("duplicate");  // já processada: só dá ack
 *     ...efeito de negócio...
 *     return right("processed");
 *   });
 *
 * O registro e o efeito vão na mesma transação: se o efeito falhar (left ou exceção), o
 * registro é desfeito junto e a próxima entrega processa de novo.
 */
export interface InboxRepository {
  /**
   * `INSERT ... ON CONFLICT DO NOTHING`. true = primeira vez (processe); false = duplicata.
   * O conflito não aborta a transação, então dá para continuar usando-a depois de um false.
   */
  register(message: InboxMessage): Promise<boolean>;
  /**
   * Retenção: apaga até `limit` registros processados antes de `cutoff` e devolve quantos.
   * Uma mensagem reentregue depois disso seria processada de novo: a retenção precisa ser maior
   * que a janela de reentrega (retries e reprocessamento da DLQ).
   */
  deleteProcessedBefore(cutoff: Date, limit: number): Promise<number>;
}
