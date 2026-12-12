import { randomBytes } from "node:crypto";
import { decodeJwt, decodeProtectedHeader, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { JoseTokenGenerator } from "./jose-token-generator";

const SECRET = randomBytes(32).toString("hex");
const ISSUER = "shop-clothes-test";
const SUB = "c0a8012e-7b1d-4f6a-9e2b-1a2b3c4d5e6f";

describe("JwtTokenGenerator", () => {
  const sut = new JoseTokenGenerator(SECRET, ISSUER);

  it("should sign a HS256 token with sub, aud, iss, iat and exp", async () => {
    const token = await sut.sign({ sub: SUB, aud: "store" });

    expect(decodeProtectedHeader(token).alg).toBe("HS256");

    const payload = decodeJwt(token);
    expect(payload).toMatchObject({ sub: SUB, aud: "store", iss: ISSUER });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(30 * 60);
  });

  it("should verify a token it signed", async () => {
    const token = await sut.sign({ sub: SUB, aud: "admin" });

    await expect(sut.verify(token, "admin")).resolves.toEqual({
      sub: SUB,
      aud: "admin",
    });
  });

  it("should reject a token for another audience", async () => {
    const token = await sut.sign({ sub: SUB, aud: "admin" });

    await expect(sut.verify(token, "store")).resolves.toBeNull();
  });

  it("should reject a token signed with another secret", async () => {
    const other = new JoseTokenGenerator(
      randomBytes(32).toString("hex"),
      ISSUER,
    );
    const token = await other.sign({ sub: SUB, aud: "store" });

    await expect(sut.verify(token, "store")).resolves.toBeNull();
  });

  it("should reject a token from another issuer", async () => {
    const other = new JoseTokenGenerator(SECRET, "someone-else");
    const token = await other.sign({ sub: SUB, aud: "store" });

    await expect(sut.verify(token, "store")).resolves.toBeNull();
  });

  it("should reject an expired token", async () => {
    const expired = new JoseTokenGenerator(SECRET, ISSUER, "-1m");
    const token = await expired.sign({ sub: SUB, aud: "store" });

    await expect(sut.verify(token, "store")).resolves.toBeNull();
  });

  it("should reject a tampered token", async () => {
    const token = await sut.sign({ sub: SUB, aud: "store" });
    const [header, , signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({ sub: "attacker", aud: "store", iss: ISSUER }),
    ).toString("base64url");

    await expect(
      sut.verify(`${header}.${forged}.${signature}`, "store"),
    ).resolves.toBeNull();
  });

  it("should reject a token without sub", async () => {
    const token = await new SignJWT()
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("store")
      .setIssuer(ISSUER)
      .setExpirationTime("5m")
      .sign(Buffer.from(SECRET, "hex"));

    await expect(sut.verify(token, "store")).resolves.toBeNull();
  });

  it("should reject garbage", async () => {
    await expect(sut.verify("not-a-jwt", "store")).resolves.toBeNull();
  });
});
