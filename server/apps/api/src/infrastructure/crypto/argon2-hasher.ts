import { randomUUID } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import type { Hasher } from "@/application/ports/hasher";

/**
 * Hash de SENHA com argon2id — o algoritmo recomendado pelo OWASP.
 *
 * Os parâmetros abaixo são o mínimo recomendado (OWASP Password Storage
 * Cheat Sheet): 19 MiB de memória, 2 iterações, 1 thread. Eles existem para
 * tornar o hash LENTO e CARO EM MEMÓRIA, o que inviabiliza ataque com GPU.
 * Se o login ficar lento demais no seu servidor, reduza `timeCost` antes de
 * mexer em `memoryCost` — é a memória que segura a GPU.
 *
 * O salt é gerado internamente e vai embutido na string de saída, por isso
 * não existe coluna de salt no banco.
 */
export class Argon2Hasher implements Hasher {
  private readonly options = {
    algorithm: 2,
    memoryCost: 19456, // 19 MiB
    timeCost: 2,
    parallelism: 1,
  };

  private dummyHash: string | null = null;

  async hash(plain: string): Promise<string> {
    return hash(plain, this.options);
  }

  async compare(plain: string, hashed: string): Promise<boolean> {
    try {
      return await verify(hashed, plain, this.options);
    } catch {
      // Hash corrompido ou em formato desconhecido: trate como senha errada,
      // nunca como erro 500 (evita vazar informação pela resposta).
      return false;
    }
  }

  async simulateCompare(): Promise<void> {
    // Gerado uma vez e reaproveitado. A primeira chamada custa dois hashes;
    // as seguintes, exatamente um — o mesmo de um login real.

    this.dummyHash ??= await this.hash(randomUUID());

    await this.compare("dummy-password", this.dummyHash);
  }
}
