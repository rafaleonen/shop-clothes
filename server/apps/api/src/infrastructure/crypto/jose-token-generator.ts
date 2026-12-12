import { jwtVerify, SignJWT } from "jose";
import type {
  AccessTokenPayload,
  TokenAudience,
  TokenGenerator,
} from "@/application/ports/token-generator";

const EXPIRES_IN = "30m";

export class JoseTokenGenerator implements TokenGenerator {
  private readonly key: Uint8Array;

  constructor(
    secretKey: string,
    private readonly issuer: string,
    private readonly expiresIn = EXPIRES_IN,
  ) {
    this.key = Buffer.from(secretKey, "hex");
  }

  async sign({ sub, aud }: AccessTokenPayload): Promise<string> {
    return new SignJWT()
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(sub)
      .setAudience(aud)
      .setIssuer(this.issuer)
      .setIssuedAt()
      .setExpirationTime(this.expiresIn)
      .sign(this.key);
  }

  async verify(
    token: string,
    aud: TokenAudience,
  ): Promise<AccessTokenPayload | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ["HS256"],
        audience: aud,
        issuer: this.issuer,
      });

      return payload.sub ? { sub: payload.sub, aud } : null;
    } catch {
      return null;
    }
  }
}
