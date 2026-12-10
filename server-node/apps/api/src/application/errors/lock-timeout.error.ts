/**
 * A transação desistiu de esperar o lock de uma linha (o `lock_timeout` do banco estourou):
 * outra transação segurou o mesmo saldo por tempo demais. Nada foi gravado (rollback).
 *
 * Não é erro de negócio nem bug: é falta de capacidade momentânea, e repetir resolve. Por isso
 * é lançado (não `left`): no HTTP vira 503 com `Retry-After`; num consumer, a exceção faz a
 * mensagem voltar pelo retry com atraso.
 */
export class LockTimeoutError extends Error {
  override readonly name = "LockTimeoutError";

  constructor(options?: ErrorOptions) {
    super("Tempo esgotado esperando um lock no banco", options);
  }
}
