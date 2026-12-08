import { describe, expect, it } from "vitest";
import { makeUser } from "@test/factories/make-user";
import { email, personName, phone } from "@test/helpers/value-objects";
import { User, type CreateUserProps } from "./user.entity";

const NOW = new Date("2026-01-01T10:00:00Z");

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

  describe("changeName", () => {
    it("troca o nome por outro PersonName", () => {
      const user = makeUser();
      user.changeName(personName("Maria Souza"));
      expect(user.name.value).toBe("Maria Souza");
    });
  });
});
