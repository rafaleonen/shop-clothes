import { beforeEach, describe, expect, it } from "vitest";
import { makeRefreshToken } from "@test/factories/make-refresh-token";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { Logout } from "./logout.use-case";

const NOW = new Date("2026-01-02T10:00:00Z");
const EARLIER = new Date("2026-01-01T12:00:00Z");

describe("Logout", () => {
  let refreshTokens: InMemoryRefreshTokenRepository;
  let sut: Logout;

  const revokedAt = (id: string) => refreshTokens.items.find((t) => t.id === id)?.revokedAt;

  beforeEach(() => {
    // FakeRefreshTokenGenerator: hash("x") = "hash:x".
    refreshTokens = new InMemoryRefreshTokenRepository([
      // família-1: o token atual e um já rotacionado
      makeRefreshToken({ tokenHash: "hash:atual", familyId: "familia-1" }, "atual"),
      makeRefreshToken(
        { tokenHash: "hash:antigo", familyId: "familia-1", revokedAt: EARLIER },
        "antigo",
      ),
      // outro login (outro dispositivo) do mesmo usuário
      makeRefreshToken({ tokenHash: "hash:celular", familyId: "familia-2" }, "celular"),
    ]);
    sut = new Logout(refreshTokens, new FakeRefreshTokenGenerator(), new FixedClock(NOW));
  });

  it("revoga a família do token e mais nada", async () => {
    await sut.execute({ refreshToken: "atual" });

    expect(revokedAt("atual")).toEqual(NOW);
    expect(revokedAt("antigo")).toEqual(EARLIER); // mantém a primeira revogação
    expect(revokedAt("celular")).toBeNull(); // outra sessão segue ativa
  });

  it("é idempotente: repetir não muda a data", async () => {
    await sut.execute({ refreshToken: "atual" });
    await new Logout(
      refreshTokens,
      new FakeRefreshTokenGenerator(),
      new FixedClock(new Date("2026-01-03T10:00:00Z")),
    ).execute({ refreshToken: "atual" });

    expect(revokedAt("atual")).toEqual(NOW);
  });

  it.each([
    ["sem cookie", undefined],
    ["cookie vazio", ""],
    ["token desconhecido", "inventado"],
  ])("%s: termina sem erro e sem revogar nada", async (_, refreshToken) => {
    await expect(
      sut.execute(refreshToken === undefined ? {} : { refreshToken }),
    ).resolves.toBeUndefined();

    expect(refreshTokens.items.filter((t) => t.revokedAt === null)).toHaveLength(2);
  });
});
