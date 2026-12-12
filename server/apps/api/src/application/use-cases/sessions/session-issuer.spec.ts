import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import { describe, expect, it } from "vitest";
import { makeUser } from "@test/factories/make-user";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { SessionIssuer } from "./session-issuer";

const NOW = new Date("2026-03-01T12:00:00Z");
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

describe("SessionIssuer", () => {
  const setup = () => {
    const refreshTokens = new InMemoryRefreshTokenRepository();
    const sut = new SessionIssuer(
      refreshTokens,
      new FakeRefreshTokenGenerator(),
      new FakeTokenGenerator(),
      new SequentialIdGenerator(),
      new FixedClock(NOW),
      TTL_MS,
    );
    return { sut, refreshTokens };
  };

  it("assina o access token da audience e grava só o hash do refresh token", async () => {
    const { sut, refreshTokens } = setup();
    const user = makeUser({}, "user-1");

    const session = await sut.issue(user, "admin");

    expect(session).toEqual({
      user,
      accessToken: "fake-token:admin:user-1",
      refreshToken: "refresh-1",
      refreshTokenExpiresAt: new Date(NOW.getTime() + TTL_MS),
    });
    const [saved] = refreshTokens.items;
    expect(saved).toMatchObject({
      id: "id-1",
      familyId: "id-2",
      audience: AudienceEnum.Admin,
      userId: "user-1",
      tokenHash: "hash:refresh-1",
      createdAt: NOW,
      revokedAt: null,
    });
  });

  it("cada sessão abre uma família nova", async () => {
    const { sut, refreshTokens } = setup();

    await sut.issue(makeUser(), "store");
    await sut.issue(makeUser(), "store");

    const families = refreshTokens.items.map((t) => t.familyId);
    expect(new Set(families).size).toBe(2);
  });
});
