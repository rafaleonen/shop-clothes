import { expect } from "vitest";
import { type Either, unwrapEither } from "@/core/either";

/** Garante que o Either é Right e devolve o valor de sucesso já tipado. */
export function expectRight<L, R>(either: Either<L, R>): R {
  expect(either.isRight(), "esperava Right, veio Left").toBe(true);
  return unwrapEither(either) as R; // seguro: o expect acima garantiu que é Right
}

/** Garante que o Either é Left e devolve o erro já tipado. */
export function expectLeft<L, R>(either: Either<L, R>): L {
  expect(either.isLeft(), "esperava Left, veio Right").toBe(true);
  return unwrapEither(either) as L; // seguro: o expect acima garantiu que é Left
}
