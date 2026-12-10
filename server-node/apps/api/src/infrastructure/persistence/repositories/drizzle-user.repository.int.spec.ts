import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { UserRoleEnum } from "@/domain/enums/user.enums";
import { EmailAlreadyInUseError } from "@/domain/errors/user.errors";
import { makeUser } from "@test/factories/make-user";
import { expectLeft, expectRight } from "@test/helpers/either";
import { startTestDatabase, type TestDatabase } from "@test/helpers/postgres";
import { email, personName, phone } from "@test/helpers/value-objects";
import { DrizzleUserRepository } from "./drizzle-user.repository";

const MARIA_ID = "00000000-0000-4000-8000-000000000001";
const JOAO_ID = "00000000-0000-4000-8000-000000000002";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";

const CREATED_AT = new Date("2026-01-01T10:00:00Z");

const maria = (override: Parameters<typeof makeUser>[0] = {}) =>
  makeUser(override, MARIA_ID);
const joao = () =>
  makeUser(
    { name: personName("João Souza"), email: email("joao@example.com") },
    JOAO_ID,
  );

describe("DrizzleUserRepository", () => {
  let database: TestDatabase;
  let repository: DrizzleUserRepository;

  beforeAll(async () => {
    database = await startTestDatabase();
    repository = new DrizzleUserRepository(database.db);
  }, 120_000);

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  describe("create / findById", () => {
    it("grava e lê o usuário com os mesmos dados", async () => {
      expectRight(
        await repository.create(
          maria({
            role: UserRoleEnum.Admin,
            updatedAt: new Date("2026-01-02T10:00:00.123Z"),
          }),
        ),
      );

      const found = await repository.findById(MARIA_ID);

      expect(found?.id).toBe(MARIA_ID);
      expect(found?.name.value).toBe("Maria Silva");
      expect(found?.email.value).toBe("maria@example.com");
      expect(found?.role).toBe(UserRoleEnum.Admin);
      expect(found?.passwordHash).toBe("hashed-password");
      expect(found?.phone?.value).toBe("11987654321");
      expect(found?.createdAt).toEqual(CREATED_AT);
      expect(found?.updatedAt).toEqual(new Date("2026-01-02T10:00:00.123Z"));
    });

    it("grava e lê usuário sem telefone", async () => {
      expectRight(await repository.create(maria({ phone: null })));

      expect((await repository.findById(MARIA_ID))?.phone).toBeNull();
    });

    it("devolve null quando o usuário não existe", async () => {
      expect(await repository.findById(MISSING_ID)).toBeNull();
    });

    it("e-mail repetido devolve EmailAlreadyInUseError e não grava", async () => {
      expectRight(await repository.create(maria()));

      const error = expectLeft(
        await repository.create(
          makeUser({ email: email("maria@example.com") }, JOAO_ID),
        ),
      );

      expect(error).toBeInstanceOf(EmailAlreadyInUseError);
      expect(error).toMatchObject({ code: "email_already_in_use" });
      expect(await repository.findById(JOAO_ID)).toBeNull();
    });
  });

  describe("find", () => {
    it("devolve só os usuários do papel, ordenados por nome", async () => {
      expectRight(await repository.create(maria()));
      expectRight(await repository.create(joao()));
      expectRight(
        await repository.create(
          makeUser(
            {
              name: personName("Carlos Admin"),
              email: email("carlos@example.com"),
              role: UserRoleEnum.Admin,
            },
            "00000000-0000-4000-8000-000000000003",
          ),
        ),
      );

      const firstPage = { pageSize: 10 };
      const customers = await repository.find(UserRoleEnum.Customer, firstPage);
      const admins = await repository.find(UserRoleEnum.Admin, firstPage);

      expect(customers.items.map((u) => u.name.value)).toEqual(["João Souza", "Maria Silva"]);
      expect(customers.nextCursor).toBeNull();
      expect(admins.items.map((u) => u.id)).toEqual(["00000000-0000-4000-8000-000000000003"]);
    });

    it("keyset: a próxima página começa depois do (nome, id) do cursor", async () => {
      expectRight(await repository.create(maria()));
      expectRight(await repository.create(joao()));

      const first = await repository.find(UserRoleEnum.Customer, { pageSize: 1 });
      expect(first.nextCursor).toMatchObject({ name: "João Souza" });

      const after = first.nextCursor!;
      const second = await repository.find(UserRoleEnum.Customer, { after, pageSize: 1 });
      expect(second.items.map((u) => u.name.value)).toEqual(["Maria Silva"]);
      expect(second.nextCursor).toBeNull();
    });
  });

  describe("findByEmail", () => {
    it("encontra pelo e-mail normalizado", async () => {
      expectRight(await repository.create(maria()));

      const found = await repository.findByEmail(email("  MARIA@Example.com "));

      expect(found?.id).toBe(MARIA_ID);
    });

    it("devolve null quando nenhum e-mail bate", async () => {
      expectRight(await repository.create(maria()));

      expect(await repository.findByEmail(email("x@example.com"))).toBeNull();
    });
  });

  describe("update", () => {
    it("grava as alterações e mantém o createdAt original", async () => {
      expectRight(await repository.create(maria()));

      expectRight(
        await repository.update(
          maria({
            name: personName("Maria Souza"),
            email: email("maria.souza@example.com"),
            role: UserRoleEnum.Admin,
            passwordHash: "new-hash",
            phone: phone("21912345678"),
            createdAt: new Date("2030-01-01T00:00:00Z"), // ignorado pelo SET
            updatedAt: new Date("2026-02-01T10:00:00Z"),
          }),
        ),
      );

      const found = await repository.findById(MARIA_ID);
      expect(found?.name.value).toBe("Maria Souza");
      expect(found?.email.value).toBe("maria.souza@example.com");
      expect(found?.role).toBe(UserRoleEnum.Admin);
      expect(found?.passwordHash).toBe("new-hash");
      expect(found?.phone?.value).toBe("21912345678");
      expect(found?.createdAt).toEqual(CREATED_AT);
      expect(found?.updatedAt).toEqual(new Date("2026-02-01T10:00:00Z"));
    });

    it("remove o telefone", async () => {
      expectRight(await repository.create(maria()));

      expectRight(await repository.update(maria({ phone: null })));

      expect((await repository.findById(MARIA_ID))?.phone).toBeNull();
    });

    it("e-mail de outro usuário devolve EmailAlreadyInUseError e não altera", async () => {
      expectRight(await repository.create(maria()));
      expectRight(await repository.create(joao()));

      const error = expectLeft(
        await repository.update(
          maria({
            name: personName("Outra"),
            email: email("joao@example.com"),
          }),
        ),
      );

      expect(error).toBeInstanceOf(EmailAlreadyInUseError);
      const found = await repository.findById(MARIA_ID);
      expect(found?.email.value).toBe("maria@example.com");
      expect(found?.name.value).toBe("Maria Silva");
    });

    it("usuário inexistente não cria nada", async () => {
      expectRight(await repository.update(maria()));

      expect(await repository.findById(MARIA_ID)).toBeNull();
    });
  });
});
