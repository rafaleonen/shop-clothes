import { describe, expect, it } from "vitest";
import { CryptoRefreshTokenGenerator } from "./crypto-refresh-token-generator";

const sut = new CryptoRefreshTokenGenerator();

describe("CryptoRefreshTokenGenerator", () => {
  it("should generator tokens different for each layer", () => {
    expect(sut.generate().token).not.toBe(sut.generate().token);
  });

  it("should returns the hash of the token itself", () => {
    const { token, hash } = sut.generate();

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(sut.hash(token)).toBe(hash);
  });
});
