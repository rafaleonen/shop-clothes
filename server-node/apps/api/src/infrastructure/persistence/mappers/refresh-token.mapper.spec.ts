import { AudienceEnum } from "@/domain/enums/refresh-token.enums";
import { describe, expect, it } from "vitest";
import { makeRefreshToken } from "@test/factories/make-refresh-token";
import { RefreshTokenMapper } from "./refresh-token.mapper";

const row = {
  id: "refresh-token-1",
  userId: "user-1",
  tokenHash: "hash-1",
  familyId: "family-1",
  audience: "ADMIN" as const,
  createdAt: "2026-01-01T10:00:00.000Z",
  expiresAt: "2026-01-08T10:00:00.000Z",
  revokedAt: null,
};

describe("RefreshTokenMapper", () => {
  describe("toDomain", () => {
    it("monta o token ativo a partir da linha", () => {
      const token = RefreshTokenMapper.toDomain(row);

      expect(token.id).toBe("refresh-token-1");
      expect(token.userId).toBe("user-1");
      expect(token.tokenHash).toBe("hash-1");
      expect(token.familyId).toBe("family-1");
      expect(token.audience).toBe(AudienceEnum.Admin);
      expect(token.createdAt).toEqual(new Date("2026-01-01T10:00:00Z"));
      expect(token.expiresAt).toEqual(new Date("2026-01-08T10:00:00Z"));
      expect(token.revokedAt).toBeNull();
      expect(token.isRevoked).toBe(false);
    });

    it("converte revokedAt preenchido em Date", () => {
      const token = RefreshTokenMapper.toDomain({
        ...row,
        revokedAt: "2026-01-02T10:00:00.000Z",
      });

      expect(token.revokedAt).toEqual(new Date("2026-01-02T10:00:00Z"));
      expect(token.isRevoked).toBe(true);
    });
  });

  describe("toPersistence", () => {
    it("converte o token na linha, com datas em ISO", () => {
      const token = makeRefreshToken({
        revokedAt: new Date("2026-01-03T08:00:00Z"),
      });

      expect(RefreshTokenMapper.toPersistence(token)).toEqual({
        id: "refresh-token-1",
        userId: "user-1",
        tokenHash: "hash-1",
        familyId: "family-1",
        audience: "STORE",
        createdAt: "2026-01-01T10:00:00.000Z",
        expiresAt: "2026-01-08T10:00:00.000Z",
        revokedAt: "2026-01-03T08:00:00.000Z",
      });
    });

    it("grava revokedAt nulo como null (não undefined)", () => {
      const persisted = RefreshTokenMapper.toPersistence(makeRefreshToken());

      expect(persisted.revokedAt).toBeNull();
    });
  });

  it.each([null, "2026-01-02T10:00:00.000Z"])(
    "ida e volta preserva a linha (revokedAt = %s)",
    (revokedAt) => {
      const original = { ...row, revokedAt };

      expect(
        RefreshTokenMapper.toPersistence(RefreshTokenMapper.toDomain(original)),
      ).toEqual(original);
    },
  );
});
