import type {
  AccessTokenPayload,
  TokenAudience,
  TokenGenerator,
} from "@/application/ports/token-generator";

export class FakeTokenGenerator implements TokenGenerator {
  async sign({ sub, aud }: AccessTokenPayload): Promise<string> {
    return `fake-token:${aud}:${sub}`;
  }

  async verify(
    token: string,
    aud: TokenAudience,
  ): Promise<AccessTokenPayload | null> {
    const [prefix, tokenAud, sub] = token.split(":");
    if (prefix !== "fake-token" || tokenAud !== aud || !sub) return null;
    return { sub, aud };
  }
}
