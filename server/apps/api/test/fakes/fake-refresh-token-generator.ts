import type {
  RefreshTokenGenerated,
  RefreshTokenGenerator,
} from "@/application/ports/refresh-token-generator";

/** Tokens previsíveis: "refresh-1", "refresh-2"... com hash "hash:<token>". */
export class FakeRefreshTokenGenerator implements RefreshTokenGenerator {
  private count = 0;

  generate(): RefreshTokenGenerated {
    this.count++;
    const token = `refresh-${this.count}`;
    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return `hash:${token}`;
  }
}
