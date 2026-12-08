/**
 * Hash de SENHA. Implementação real: argon2id.
 *
 * Senha exige hash LENTO e com salt ALEATÓRIO: mesmo texto gera hashes
 * diferentes, e por isso a comparação precisa de `compare` (não dá para
 * hashear de novo e comparar strings).
 */

export interface Hasher {
  hash(plain: string): Promise<string>;
  compare(plain: string, hash: string): Promise<boolean>;
  /**
   * Gasta o mesmo tempo de um `compare` real, sem comparar com nada.
   *
   * Existe por causa de ataque de temporização: se o login responde em 3ms
   * quando o email não existe e em 120ms quando existe (porque só aí o argon2
   * roda), dá para descobrir quem é cliente cronometrando as respostas.
   * Chamando isto no caminho do "email não encontrado", os dois casos levam
   * o mesmo tempo.
   */
  simulateCompare(): Promise<void>;
}
