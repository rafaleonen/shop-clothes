import { beforeEach, describe, expect, it } from "vitest";
import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import {
  InvalidRefreshTokenError,
  RefreshTokenExpiredError,
  RefreshTokenReusedError,
} from "@/domain/errors/refresh-token.errors";
import { makeRefreshToken } from "@test/factories/make-refresh-token";
import { makeUser } from "@test/factories/make-user";
import { FakeRefreshTokenGenerator } from "@test/fakes/fake-refresh-token-generator";
import { FakeTokenGenerator } from "@test/fakes/fake-token-generator";
import { FixedClock } from "@test/fakes/fixed-clock";
import { SequentialIdGenerator } from "@test/fakes/sequential-id-generator";
import { expectLeft, expectRight } from "@test/helpers/either";
import { email } from "@test/helpers/value-objects";
import { InMemoryRefreshTokenRepository } from "@test/repositories/in-memory-refresh-token.repository";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { RefreshSession, type RefreshSessionInput } from "./refresh-session.use-case";

// makeRefreshToken: criado em 01/01 10h, expira em 08/01 10h.
const NOW = new Date("2026-01-02T10:00:00Z");
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Outro refresh revoga o token entre a leitura e a escrita: o rotate do banco devolve false. */
class RacingRefreshTokenRepository extends InMemoryRefreshTokenRepository {
  override rotate(): Promise<boolean> {
    return Promise.resolve(false);
  }
}

describe("RefreshSession", () => {
  let refreshTokens: InMemoryRefreshTokenRepository;
  let users: InMemoryUserRepository;

  // FakeRefreshTokenGenerator: hash("x") = "hash:x"; o próximo gerado é "refresh-1".
  const tokens = () => [
    makeRefreshToken({ tokenHash: "hash:loja", familyId: "familia-loja", userId: "maria" }, "rt-loja"),
    makeRefreshToken(
      {
        tokenHash: "hash:painel",
        familyId: "familia-painel",
        userId: "carlos",
        audience: AudienceEnum.Admin,
      },
      "rt-painel",
    ),
  ];

  const setup = (repository = new InMemoryRefreshTokenRepository(tokens())) => {
    refreshTokens = repository;
    return new RefreshSession(
      refreshTokens,
      users,
      new FakeRefreshTokenGenerator(),
      new FakeTokenGenerator(),
      new SequentialIdGenerator("rt-new"),
      new FixedClock(NOW),
      TTL_MS,
    );
  };

  const revokedAt = (id: string) => refreshTokens.items.find((t) => t.id === id)?.revokedAt;

  beforeEach(() => {
    users = new InMemoryUserRepository([
      makeUser({}, "maria"),
      makeUser({ email: email("carlos@example.com"), role: UserRoleEnum.Admin }, "carlos"),
    ]);
  });

  /** Padrão: o cookie "loja" na rota da loja. `refreshToken: undefined` = sem cookie. */
  const refresh = (
    override: { refreshToken?: string | undefined; audience?: RefreshSessionInput["audience"] } = {},
  ) => {
    const refreshToken = "refreshToken" in override ? override.refreshToken : "loja";
    return setup().execute({
      audience: override.audience ?? "store",
      ...(refreshToken !== undefined && { refreshToken }),
    });
  };

  it.each([
    ["loja", "loja", "store", "maria", "rt-loja"],
    ["painel", "painel", "admin", "carlos", "rt-painel"],
  ] as const)("%s: rotaciona e emite um access token da mesma audience", async (_, raw, audience, userId, oldId) => {
    const sut = setup();

    const session = expectRight(await sut.execute({ refreshToken: raw, audience }));

    expect(session).toMatchObject({
      accessToken: `fake-token:${audience}:${userId}`,
      refreshToken: "refresh-1",
      refreshTokenExpiresAt: new Date(NOW.getTime() + TTL_MS),
    });
    expect(session.user.id).toBe(userId);
    expect(revokedAt(oldId)).toEqual(NOW);
    const next = refreshTokens.items.find((t) => t.id === "rt-new-1");
    expect(next).toMatchObject({ tokenHash: "hash:refresh-1", revokedAt: null });
    expect(next?.familyId).toBe(refreshTokens.items.find((t) => t.id === oldId)?.familyId);
  });

  it.each([
    ["sem cookie", { refreshToken: undefined }],
    ["token desconhecido", { refreshToken: "inventado" }],
    ["token da loja na rota do painel", { audience: "admin" as const }],
    ["token do painel na rota da loja", { refreshToken: "painel" }],
  ])("%s → InvalidRefreshTokenError, sem rotacionar", async (_, override) => {
    const error = expectLeft(await refresh(override));

    expect(error).toBeInstanceOf(InvalidRefreshTokenError);
    expect(refreshTokens.items).toHaveLength(2);
    expect(refreshTokens.items.every((t) => t.revokedAt === null)).toBe(true);
  });

  it("admin rebaixado: recusa e revoga a família do painel", async () => {
    users = new InMemoryUserRepository([
      makeUser({ email: email("carlos@example.com"), role: UserRoleEnum.Customer }, "carlos"),
    ]);

    const error = expectLeft(await refresh({ refreshToken: "painel", audience: "admin" }));

    expect(error).toBeInstanceOf(InvalidRefreshTokenError);
    expect(revokedAt("rt-painel")).toEqual(NOW);
    expect(revokedAt("rt-loja")).toBeNull();
  });

  it("usuário apagado: recusa e revoga a família", async () => {
    users = new InMemoryUserRepository([]);

    expectLeft(await refresh());

    expect(revokedAt("rt-loja")).toEqual(NOW);
  });

  it("token já revogado (reuso) → RefreshTokenReusedError e revoga a família inteira", async () => {
    const earlier = new Date("2026-01-01T12:00:00Z");
    const sut = setup(
      new InMemoryRefreshTokenRepository([
        makeRefreshToken(
          { tokenHash: "hash:antigo", familyId: "familia-loja", userId: "maria", revokedAt: earlier },
          "rt-antigo",
        ),
        makeRefreshToken({ tokenHash: "hash:atual", familyId: "familia-loja", userId: "maria" }, "rt-atual"),
      ]),
    );

    const error = expectLeft(await sut.execute({ refreshToken: "antigo", audience: "store" }));

    expect(error).toBeInstanceOf(RefreshTokenReusedError);
    expect(revokedAt("rt-atual")).toEqual(NOW); // o atacante (ou o dono) perde a sessão
    expect(revokedAt("rt-antigo")).toEqual(earlier);
    expect(refreshTokens.items).toHaveLength(2); // nada novo emitido
  });

  it("refresh concorrente chegou antes (rotate devolve false) → reuso, revoga a família", async () => {
    const sut = setup(new RacingRefreshTokenRepository(tokens()));

    const error = expectLeft(await sut.execute({ refreshToken: "loja", audience: "store" }));

    expect(error).toBeInstanceOf(RefreshTokenReusedError);
    expect(revokedAt("rt-loja")).toEqual(NOW);
  });

  it("expirado → RefreshTokenExpiredError, sem revogar a família", async () => {
    const sut = setup(
      new InMemoryRefreshTokenRepository([
        makeRefreshToken(
          {
            tokenHash: "hash:velho",
            userId: "maria",
            expiresAt: new Date("2026-01-02T10:00:00Z"), // expira exatamente agora
          },
          "rt-velho",
        ),
      ]),
    );

    const error = expectLeft(await sut.execute({ refreshToken: "velho", audience: "store" }));

    expect(error).toBeInstanceOf(RefreshTokenExpiredError);
    expect(revokedAt("rt-velho")).toBeNull();
  });
});

