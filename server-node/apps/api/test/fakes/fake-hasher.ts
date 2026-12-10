import type { Hasher } from "@/application/ports/hasher";

/**
 * Hasher previsível para testes de caso de uso: `hash("x")` → `"hashed:x"`.
 * O Argon2Hasher real é testado no próprio spec (é lento de propósito).
 */
export class FakeHasher implements Hasher {
  simulatedCompares = 0;

  hash(plain: string): Promise<string> {
    return Promise.resolve(`hashed:${plain}`);
  }

  compare(plain: string, hash: string): Promise<boolean> {
    return Promise.resolve(hash === `hashed:${plain}`);
  }

  simulateCompare(): Promise<void> {
    this.simulatedCompares++;
    return Promise.resolve();
  }
}
