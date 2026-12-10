import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { makeRefreshToken } from "@test/factories/make-refresh-token";
import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import { RefreshToken } from "./refresh-token.entity";
import {
  RefreshTokenExpiredError,
  RefreshTokenReusedError,
} from "@/domain/errors/refresh-token.errors";

const T0 = new Date("2026-01-01T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(T0.getTime() + ms);

// makeRefreshToken: criado em T0, expira em T0 + 7 dias.
const EXPIRES = at(7 * DAY);

describe("RefreshToken", () => {
  describe("create", () => {
    it("cria ativo, com expiração = now + ttl", () => {
      const token = RefreshToken.create("rt-1", {
        userId: "user-1",
        tokenHash: "hash",
        familyId: "family-1",
        audience: AudienceEnum.Admin,
        now: T0,
        ttlMs: 7 * DAY,
      });

      expect(token.id).toBe("rt-1");
      expect(token.userId).toBe("user-1");
      expect(token.tokenHash).toBe("hash");
      expect(token.familyId).toBe("family-1");
      expect(token.audience).toBe(AudienceEnum.Admin);
      expect(token.createdAt).toBe(T0);
      expect(token.expiresAt).toEqual(EXPIRES);
      expect(token.revokedAt).toBeNull();
      expect(token.isActive(T0)).toBe(true);
    });

    it.each([0, -1, 1.5, Number.NaN])(
      "lança RangeError com ttlMs inválido (%s): é config errada, não entrada",
      (ttlMs) => {
        expect(() =>
          RefreshToken.create("rt-1", {
            userId: "u",
            tokenHash: "h",
            familyId: "f",
            audience: AudienceEnum.Admin,
            now: T0,
            ttlMs,
          }),
        ).toThrow(RangeError);
      },
    );
  });

  describe("isExpired / isActive", () => {
    it.each([
      ["antes da expiração", at(7 * DAY - 1), false],
      ["exatamente na expiração", EXPIRES, true],
      ["depois da expiração", at(8 * DAY), true],
    ])("%s → expirado = %s", (_, now, expired) => {
      const token = makeRefreshToken();
      expect(token.isExpired(now)).toBe(expired);
      expect(token.isActive(now)).toBe(!expired);
    });

    it("revogado não é ativo, mesmo dentro do prazo", () => {
      const token = makeRefreshToken({ revokedAt: at(DAY) });
      expect(token.isRevoked).toBe(true);
      expect(token.isActive(at(2 * DAY))).toBe(false);
    });
  });

  describe("revoke", () => {
    it("marca a data de revogação", () => {
      const token = makeRefreshToken();
      token.revoke(at(DAY));
      expect(token.revokedAt).toEqual(at(DAY));
    });

    it("é idempotente: mantém a primeira data", () => {
      const token = makeRefreshToken();
      token.revoke(at(DAY));
      token.revoke(at(2 * DAY));
      expect(token.revokedAt).toEqual(at(DAY));
    });
  });

  describe("rotate", () => {
    const rotation = (now: Date) => ({
      newId: "rt-2",
      newTokenHash: "hash-2",
      now,
      ttlMs: 7 * DAY,
    });

    it("revoga este token e devolve um novo na mesma família e audience", () => {
      const token = makeRefreshToken({ audience: AudienceEnum.Admin });
      const now = at(DAY);

      const next = expectRight(token.rotate(rotation(now)));

      expect(token.revokedAt).toEqual(now);
      expect(next.id).toBe("rt-2");
      expect(next.tokenHash).toBe("hash-2");
      expect(next.userId).toBe(token.userId);
      expect(next.familyId).toBe(token.familyId);
      expect(next.audience).toBe(AudienceEnum.Admin);
      expect(next.createdAt).toEqual(now);
      expect(next.expiresAt).toEqual(at(8 * DAY));
      expect(next.isActive(now)).toBe(true);
    });

    it("token já revogado → RefreshTokenReusedError com a família (sinal de roubo)", () => {
      const token = makeRefreshToken({ revokedAt: at(DAY) });

      const error = expectLeft(token.rotate(rotation(at(2 * DAY))));
      expect(error).toBeInstanceOf(RefreshTokenReusedError);
      expect(error).toMatchObject({ familyId: "family-1" });
      expect(token.revokedAt).toEqual(at(DAY));
    });

    it("token expirado → RefreshTokenExpiredError, sem revogar", () => {
      const token = makeRefreshToken();

      const error = expectLeft(token.rotate(rotation(EXPIRES)));
      expect(error).toBeInstanceOf(RefreshTokenExpiredError);
      expect(token.revokedAt).toBeNull();
    });

    it("reuso tem prioridade sobre expiração", () => {
      const token = makeRefreshToken({ revokedAt: at(DAY) });
      expect(expectLeft(token.rotate(rotation(at(30 * DAY))))).toBeInstanceOf(
        RefreshTokenReusedError,
      );
    });

    it("o token antigo não pode ser rotacionado duas vezes", () => {
      const token = makeRefreshToken();
      expectRight(token.rotate(rotation(at(DAY))));

      expect(expectLeft(token.rotate(rotation(at(DAY))))).toBeInstanceOf(
        RefreshTokenReusedError,
      );
    });
  });
});
