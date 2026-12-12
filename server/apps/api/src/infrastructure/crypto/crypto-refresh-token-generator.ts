import { createHash, randomBytes } from "node:crypto";
import type {
  RefreshTokenGenerated,
  RefreshTokenGenerator,
} from "@/application/ports/refresh-token-generator";

export class CryptoRefreshTokenGenerator implements RefreshTokenGenerator {
  generate(): RefreshTokenGenerated {
    const token = randomBytes(32).toString("base64url");
    const hash = this.hash(token);

    return { hash, token };
  }

  hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}
