import { describe, expect, it } from "vitest";
import { Argon2Hasher } from "./argon2-hasher";

const PASSWORD = "super-senha-segura";

describe("Argon2Hasher", () => {
  const sut = new Argon2Hasher();

  it("should generate an argon2id hash with the configured params", async () => {
    const hashed = await sut.hash(PASSWORD);

    expect(hashed).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hashed).not.toContain(PASSWORD);
  });

  it("should generate a different hash each time (random salt)", async () => {
    const [first, second] = await Promise.all([
      sut.hash(PASSWORD),
      sut.hash(PASSWORD),
    ]);

    expect(first).not.toBe(second);
  });

  it("should return true when password matches", async () => {
    const hashed = await sut.hash(PASSWORD);

    await expect(sut.compare(PASSWORD, hashed)).resolves.toBe(true);
  });

  it("should return false when password does not match", async () => {
    const hashed = await sut.hash(PASSWORD);

    await expect(sut.compare("wrong-password", hashed)).resolves.toBe(false);
  });

  it("should return false instead of throwing on a malformed hash", async () => {
    await expect(sut.compare(PASSWORD, "not-a-hash")).resolves.toBe(false);
  });

  it("should simulate a compare without throwing", async () => {
    await expect(sut.simulateCompare()).resolves.toBeUndefined();
    await expect(sut.simulateCompare()).resolves.toBeUndefined();
  });
});
