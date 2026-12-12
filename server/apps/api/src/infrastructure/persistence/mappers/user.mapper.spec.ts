import { describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { makeUser } from "@test/factories/make-user";
import { UserMapper } from "./user.mapper";

const row = {
  id: "user-1",
  name: "Maria Silva",
  email: "maria@example.com",
  role: "CUSTOMER" as const,
  passwordHash: "hashed-password",
  phone: "11987654321",
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-02T10:00:00.000Z",
};

describe("UserMapper", () => {
  describe("toDomain", () => {
    it("monta o usuário a partir da linha", () => {
      const user = UserMapper.toDomain(row);

      expect(user.id).toBe("user-1");
      expect(user.name.value).toBe("Maria Silva");
      expect(user.email.value).toBe("maria@example.com");
      expect(user.role).toBe(UserRoleEnum.Customer);
      expect(user.passwordHash).toBe("hashed-password");
      expect(user.phone?.value).toBe("11987654321");
      expect(user.createdAt).toEqual(new Date("2026-01-01T10:00:00Z"));
      expect(user.updatedAt).toEqual(new Date("2026-01-02T10:00:00Z"));
    });

    it.each([
      ["CUSTOMER", UserRoleEnum.Customer],
      ["ADMIN", UserRoleEnum.Admin],
    ] as const)("mapeia o papel %s", (role, expected) => {
      expect(UserMapper.toDomain({ ...row, role }).role).toBe(expected);
    });

    it("mantém phone nulo", () => {
      expect(UserMapper.toDomain({ ...row, phone: null }).phone).toBeNull();
    });
  });

  describe("toPersistence", () => {
    it("converte o usuário na linha, com datas em ISO", () => {
      const user = makeUser({ role: UserRoleEnum.Admin });

      expect(UserMapper.toPersistence(user)).toEqual({
        id: "user-1",
        name: "Maria Silva",
        email: "maria@example.com",
        role: "ADMIN",
        passwordHash: "hashed-password",
        phone: "11987654321",
        createdAt: "2026-01-01T10:00:00.000Z",
        updatedAt: "2026-01-01T10:00:00.000Z",
      });
    });

    it("grava phone nulo como null (não undefined)", () => {
      expect(
        UserMapper.toPersistence(makeUser({ phone: null })).phone,
      ).toBeNull();
    });
  });

  it.each([row, { ...row, role: "ADMIN" as const, phone: null }])(
    "ida e volta preserva a linha (%#)",
    (original) => {
      expect(UserMapper.toPersistence(UserMapper.toDomain(original))).toEqual(
        original,
      );
    },
  );
});
