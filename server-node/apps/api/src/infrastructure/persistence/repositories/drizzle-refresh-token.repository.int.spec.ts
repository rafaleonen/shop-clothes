import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RefreshToken } from "@/domain/entities/refresh-token.entity";
import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import { makeRefreshToken } from "@test/factories/make-refresh-token";
import { makeUser } from "@test/factories/make-user";
import { expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { DrizzleRefreshTokenRepository } from "./drizzle-refresh-token.repository";
import { DrizzleUserRepository } from "./drizzle-user.repository";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const FAMILY_ID = "00000000-0000-4000-8000-000000000a01";
const OTHER_FAMILY_ID = "00000000-0000-4000-8000-000000000a02";
const TOKEN_ID = "00000000-0000-4000-8000-000000000011";
const NEXT_ID = "00000000-0000-4000-8000-000000000012";
const SIBLING_ID = "00000000-0000-4000-8000-000000000013";
const OTHER_FAMILY_TOKEN_ID = "00000000-0000-4000-8000-000000000014";

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const T1 = new Date("2026-01-02T10:00:00Z");
const T2 = new Date("2026-01-03T10:00:00Z");

const token = (
  override: Parameters<typeof makeRefreshToken>[0] = {},
  id = TOKEN_ID,
) =>
  makeRefreshToken(
    {
      userId: USER_ID,
      familyId: FAMILY_ID,
      tokenHash: `hash-${id}`,
      ...override,
    },
    id,
  );

/** Faz a rotação na entidade (como o caso de uso) e devolve o token novo. */
const rotateEntity = (current: RefreshToken, now = T1): RefreshToken =>
  expectRight(
    current.rotate({
      newId: NEXT_ID,
      newTokenHash: "hash-next",
      now,
      ttlMs: TTL_MS,
    }),
  );

describe("DrizzleRefreshTokenRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleRefreshTokenRepository;

  /** Lê do banco; falha o teste se o token não existir. */
  const load = async (tokenHash: string): Promise<RefreshToken> => {
    const found = await repository.findByHash(tokenHash);
    if (!found) throw new Error(`token ${tokenHash} não está no banco`);
    return found;
  };

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleRefreshTokenRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
    expectRight(
      await new DrizzleUserRepository(database.db).create(
        makeUser({}, USER_ID),
      ),
    );
  });

  describe("create / findByHash", () => {
    it("grava e lê o token com os mesmos dados", async () => {
      await repository.create(token());

      const found = await load(`hash-${TOKEN_ID}`);

      expect(found.id).toBe(TOKEN_ID);
      expect(found.userId).toBe(USER_ID);
      expect(found.familyId).toBe(FAMILY_ID);
      expect(found.tokenHash).toBe(`hash-${TOKEN_ID}`);
      expect(found.createdAt).toEqual(new Date("2026-01-01T10:00:00Z"));
      expect(found.expiresAt).toEqual(new Date("2026-01-08T10:00:00Z"));
      expect(found.revokedAt).toBeNull();
    });

    it.each([AudienceEnum.Store, AudienceEnum.Admin])(
      "grava e lê a audience %s (ENUM token_audience)",
      async (audience) => {
        await repository.create(token({ audience }));

        expect((await repository.findByHash(`hash-${TOKEN_ID}`))?.audience).toBe(audience);
      },
    );

    it("devolve null quando nenhum hash bate", async () => {
      await repository.create(token());

      expect(await repository.findByHash("hash-inexistente")).toBeNull();
    });

    it("hash repetido lança (unique do banco)", async () => {
      await repository.create(token());

      await expect(
        repository.create(token({ tokenHash: `hash-${TOKEN_ID}` }, NEXT_ID)),
      ).rejects.toThrow();
    });
  });

  describe("revoke", () => {
    it("grava a data de revogação da entidade", async () => {
      await repository.create(token());
      const current = await load(`hash-${TOKEN_ID}`);
      current.revoke(T1);

      await repository.revoke(current);

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toEqual(T1);
    });

    it("revogar de novo mantém a data da primeira revogação", async () => {
      await repository.create(token());
      await repository.revoke(token({ revokedAt: T1 }));

      await repository.revoke(token({ revokedAt: T2 }));

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toEqual(T1);
    });

    it("token não revogado pela entidade lança RangeError e não grava", async () => {
      await repository.create(token());

      await expect(repository.revoke(token())).rejects.toBeInstanceOf(
        RangeError,
      );
      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toBeNull();
    });
  });

  describe("rotate", () => {
    it("revoga o atual e insere o próximo na mesma família", async () => {
      await repository.create(token());
      const current = await load(`hash-${TOKEN_ID}`);
      const next = rotateEntity(current);

      expect(await repository.rotate(current, next)).toBe(true);

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toEqual(T1);
      const stored = await load("hash-next");
      expect(stored.id).toBe(NEXT_ID);
      expect(stored.familyId).toBe(FAMILY_ID);
      expect(stored.userId).toBe(USER_ID);
      expect(stored.revokedAt).toBeNull();
      expect(stored.expiresAt).toEqual(new Date(T1.getTime() + TTL_MS));
    });

    it("refresh concorrente com o mesmo token: só o primeiro vence", async () => {
      await repository.create(token());
      // As duas requisições leram o token ainda ativo.
      const first = await load(`hash-${TOKEN_ID}`);
      const second = await load(`hash-${TOKEN_ID}`);
      const firstNext = rotateEntity(first, T1);
      const secondNext = expectRight(
        second.rotate({
          newId: SIBLING_ID,
          newTokenHash: "hash-sibling",
          now: T2,
          ttlMs: TTL_MS,
        }),
      );

      expect(await repository.rotate(first, firstNext)).toBe(true);
      expect(await repository.rotate(second, secondNext)).toBe(false);

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toEqual(T1);
      expect(await repository.findByHash("hash-sibling")).toBeNull();
    });

    it("token já revogado no banco devolve false e não insere o próximo", async () => {
      await repository.create(token());
      const current = await load(`hash-${TOKEN_ID}`);
      await repository.revoke(token({ revokedAt: T1 }));
      const next = rotateEntity(current, T2);

      expect(await repository.rotate(current, next)).toBe(false);

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toEqual(T1);
      expect(await repository.findByHash("hash-next")).toBeNull();
    });

    it("falha ao inserir o próximo desfaz a revogação do atual", async () => {
      await repository.create(token());
      await repository.create(token({ tokenHash: "hash-next" }, SIBLING_ID));
      const current = await load(`hash-${TOKEN_ID}`);
      const next = rotateEntity(current); // hash-next já existe: unique viola

      await expect(repository.rotate(current, next)).rejects.toThrow();

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toBeNull();
    });

    it("token atual não revogado pela entidade lança RangeError", async () => {
      await repository.create(token());

      await expect(
        repository.rotate(token(), token({}, NEXT_ID)),
      ).rejects.toBeInstanceOf(RangeError);
      expect(await repository.findByHash(`hash-${NEXT_ID}`)).toBeNull();
    });
  });

  describe("revokeFamily", () => {
    it("revoga os ativos da família, preserva os já revogados e não toca outras famílias", async () => {
      await repository.create(token());
      await repository.create(token({ revokedAt: T1 }, SIBLING_ID));
      await repository.create(
        token({ familyId: OTHER_FAMILY_ID }, OTHER_FAMILY_TOKEN_ID),
      );

      await repository.revokeFamily(FAMILY_ID, T2);

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toEqual(T2);
      expect((await load(`hash-${SIBLING_ID}`)).revokedAt).toEqual(T1);
      expect(
        (await load(`hash-${OTHER_FAMILY_TOKEN_ID}`)).revokedAt,
      ).toBeNull();
    });

    it("família sem tokens não faz nada", async () => {
      await repository.create(token());

      await repository.revokeFamily(OTHER_FAMILY_ID, T2);

      expect((await load(`hash-${TOKEN_ID}`)).revokedAt).toBeNull();
    });
  });
});
