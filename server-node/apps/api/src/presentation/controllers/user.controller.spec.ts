import { beforeEach, describe, expect, it } from "vitest";
import { ChangeUserPassword } from "@/application/use-cases/user/change-user-password.use-case";
import { LoadUserByEmail } from "@/application/use-cases/user/load-user-by-email.use-case";
import { LoadUserById } from "@/application/use-cases/user/load-user-by-id.use-case";
import { LoadUsers } from "@/application/use-cases/user/load-users.use-case";
import { UpdateUser } from "@/application/use-cases/user/update-user.use-case";
import { makeUser } from "@test/factories/make-user";
import { FakeHasher } from "@test/fakes/fake-hasher";
import { FixedClock } from "@test/fakes/fixed-clock";
import { ReplySpy } from "@test/fakes/reply-spy";
import { InMemoryUserRepository } from "@test/repositories/in-memory-user.repository";
import { UserController } from "./user.controller";

describe("UserController", () => {
  let users: InMemoryUserRepository;
  let reply: ReplySpy;
  let sut: UserController;

  const asReply = () => reply.reply;

  beforeEach(() => {
    users = new InMemoryUserRepository([
      makeUser({ passwordHash: "hashed:senha123" }, "user-1"), // FakeHasher: hash("senha123")
    ]);
    reply = new ReplySpy();
    const clock = new FixedClock();
    const hasher = new FakeHasher();
    sut = new UserController({
      list: new LoadUsers(users),
      findById: new LoadUserById(users),
      findByEmail: new LoadUserByEmail(users),
      update: new UpdateUser(users, clock),
      changePassword: new ChangeUserPassword(users, hasher, clock),
    });
  });

  it("left do caso de uso vira resposta de erro pelo kind (404)", async () => {
    await sut.findById("missing", asReply());

    expect(reply.statusCode).toBe(404);
    expect(reply.body).toMatchObject({ code: "user_not_found" });
  });

  it("update: repassa só os campos enviados", async () => {
    const body = await sut.update("user-1", { phone: null }, asReply());

    expect(body).toMatchObject({ name: "Maria Silva", phone: null });
  });

  it("changePassword: 204 sem corpo", async () => {
    await sut.changePassword(
      "user-1",
      {
        currentPassword: "senha123",
        newPassword: "nova-senha-456",
        newPasswordConfirm: "nova-senha-456",
      },
      asReply(),
    );

    expect(reply.statusCode).toBe(204);
    expect(reply.body).toBeUndefined();
  });
});
