/**
 * Porta da idempotência: o notification não tem banco próprio. Uma chave por canal e por
 * mensagem (`notification:{canal}:{messageId}`), marcada só depois do envio.
 */
export interface Deduplicator {
  wasSent(key: string): Promise<boolean>;
  markSent(key: string): Promise<void>;
}

export const dedupKey = (channel: string, messageId: string) => `notification:${channel}:${messageId}`;
