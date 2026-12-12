/**
 * Hora atual vinda de fora: casos de uso nunca chamam `new Date()`.
 * Nos testes, um relógio fixo torna o resultado determinístico.
 */
export interface Clock {
  now(): Date;
}
