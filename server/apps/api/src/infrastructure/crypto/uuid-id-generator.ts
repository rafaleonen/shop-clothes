import { v7 } from "uuid";
import type { IdGenerator } from "@/application/ports/id-generator";

/**
 * UUID v7: os primeiros 48 bits são o timestamp em ms, e o pacote `uuid` mantém
 * um contador dentro do mesmo ms. Resultado: ids estritamente crescentes neste
 * processo, o que permite paginar por id (`WHERE id > :cursor ORDER BY id`) e
 * mantém o índice do Postgres compacto (inserções sempre no fim da B-tree).
 *
 * Não usamos `randomUUIDv7` do node:crypto: ele não tem o contador, então ids
 * gerados no mesmo ms saem em ordem aleatória entre si.
 */
export class UuidIdGenerator implements IdGenerator {
  generate(): string {
    return v7();
  }
}
