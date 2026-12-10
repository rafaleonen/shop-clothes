/**
 * Regras do simulador pelo final do cartão (tabela em contracts/payment.openapi.yaml).
 * Funções puras: quem guarda as tentativas por chave é o IdempotencyStore.
 */

/** Tentativas da mesma chave que o `0003` responde 503 antes de aceitar. */
const FLAKY_FAILURES = 2;

export const DECLINE_REASON = "Recusado: sem saldo";

/**
 * O gateway está fora do ar para esta tentativa? `attempt` começa em 1 e conta as tentativas
 * da mesma `Idempotency-Key`.
 */
export function isUnavailableFor(cardLast4: string, attempt: number): boolean {
  if (cardLast4 === "0004") return true;
  if (cardLast4 === "0003") return attempt <= FLAKY_FAILURES;
  return false;
}

export type ChargeDecision = { status: "APPROVED" } | { status: "DECLINED"; reason: string };

/** Resultado do processamento da cobrança. Qualquer final fora da tabela é aprovado. */
export function decideCharge(cardLast4: string): ChargeDecision {
  return cardLast4 === "0002" ? { status: "DECLINED", reason: DECLINE_REASON } : { status: "APPROVED" };
}
