import { describe, expect, it } from "vitest";
import { makeUser } from "@test/factories/make-user";
import { email, personName, phone } from "@test/helpers/value-objects";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { User, type CreateUserProps } from "./user.entity";

const NOW = new Date("2026-01-01T10:00:00Z");
const LATER = new Date("2026-02-01T10:00:00Z");

const props = (): CreateUserProps => ({
  name: personName("Maria Silva"),
  email: email("maria@example.com"),
  passwordHash: "hash",
  phone: phone("11987654321"),
  now: NOW,
});

describe("User", () => {
  describe("create", () => {
    it("cria o usuário com os value objects recebidos e as datas iguais", () => {
      const p = props();
      const user = User.create("user-1", p);

      expect(user.id).toBe("user-1");
      expect(user.name).toBe(p.name);
      expect(user.email).toBe(p.email);
      expect(user.passwordHash).toBe("hash");
      expect(user.createdAt).toBe(NOW);
      expect(user.updatedAt).toBe(NOW);
    });
  });

  it("nasce como CUSTOMER quando o papel não é informado", () => {
    expect(User.create("user-1", props()).role).toBe(UserRoleEnum.Customer);
  });

  describe("mudanças", () => {
    it.each([
      ["changeName", (u: User) => u.changeName(personName("Maria Souza"), LATER), (u: User) => u.name.value, "Maria Souza"],
      ["changeEmail", (u: User) => u.changeEmail(email("maria.souza@example.com"), LATER), (u: User) => u.email.value, "maria.souza@example.com"],
      ["changePhone", (u: User) => u.changePhone(phone("21912345678"), LATER), (u: User) => u.phone?.value, "21912345678"],
      ["changePhone(null)", (u: User) => u.changePhone(null, LATER), (u: User) => u.phone, null],
      ["changePassword", (u: User) => u.changePassword("novo-hash", LATER), (u: User) => u.passwordHash, "novo-hash"],
    ] as const)("%s troca o valor e atualiza updatedAt, sem mexer em createdAt", (_, change, read, expected) => {
      const user = makeUser();

      change(user);

      expect(read(user)).toBe(expected);
      expect(user.updatedAt).toBe(LATER);
      expect(user.createdAt).toEqual(NOW);
    });
  });
});
