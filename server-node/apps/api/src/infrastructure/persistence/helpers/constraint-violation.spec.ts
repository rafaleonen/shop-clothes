import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm/errors";
import {
  getForeignKeyViolationConstraint,
  getUniqueViolationConstraint,
  isLockTimeout,
} from "./constraint-violation";

function pgError(code: string, constraintName?: string): Error {
  return Object.assign(new Error("erro do postgres"), {
    code,
    constraint: constraintName,
  });
}

describe.each([
  {
    name: "getUniqueViolationConstraint",
    fn: getUniqueViolationConstraint,
    code: "23505",
    constraint: "categories_slug_key",
    otherCode: "23503",
  },
  {
    name: "getForeignKeyViolationConstraint",
    fn: getForeignKeyViolationConstraint,
    code: "23503",
    constraint: "products_category_id_fkey",
    otherCode: "23505",
  },
])("$name", ({ fn, code, constraint, otherCode }) => {
  it("devolve a constraint do erro do driver", () => {
    expect(fn(pgError(code, constraint))).toBe(constraint);
  });

  it("desembrulha o DrizzleQueryError pelo cause", () => {
    const error = new DrizzleQueryError(
      "insert ...",
      [],
      pgError(code, constraint),
    );
    expect(fn(error)).toBe(constraint);
  });

  it.each([
    ["o outro SQLSTATE", pgError(otherCode, constraint)],
    ["o SQLSTATE certo sem constraint", pgError(code)],
    ["erro comum", new Error("boom")],
    ["valor que não é objeto", code],
    ["null", null],
  ])("devolve null para %s", (_, error) => {
    expect(fn(error)).toBeNull();
  });

  it("não entra em loop com cause circular", () => {
    const error = new Error("a") as Error & { cause?: unknown };
    error.cause = error;
    expect(fn(error)).toBeNull();
  });
});

describe("isLockTimeout", () => {
  it("acha o 55P03 na cadeia de cause", () => {
    expect(isLockTimeout(new DrizzleQueryError("SELECT ... FOR UPDATE", [], pgError("55P03")))).toBe(true);
  });

  it.each([
    ["outro SQLSTATE", pgError("23505", "users_email_key")],
    ["erro sem code", new Error("x")],
    ["não é objeto", "55P03"],
  ])("%s → false", (_, error) => {
    expect(isLockTimeout(error)).toBe(false);
  });
});
