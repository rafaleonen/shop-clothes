import { describe, expect, it } from "vitest";
import { type Either, combine, left, right, unwrapEither } from "./either";

class DivisionByZeroError extends Error {}

const divide = (a: number, b: number): Either<DivisionByZeroError, number> =>
  b === 0 ? left(new DivisionByZeroError()) : right(a / b);

describe("Either", () => {
  it("right representa sucesso e carrega o valor", () => {
    const result = divide(10, 2);

    expect(result.isRight()).toBe(true);
    expect(result.isLeft()).toBe(false);
    expect(result.value).toBe(5);
  });

  it("left representa erro e carrega o erro", () => {
    const result = divide(10, 0);

    expect(result.isLeft()).toBe(true);
    expect(result.isRight()).toBe(false);
    expect(result.value).toBeInstanceOf(DivisionByZeroError);
  });

  it("estreita o tipo de value após a checagem", () => {
    const result = divide(9, 3);

    if (result.isLeft()) throw new Error("esperava right");
    const value: number = result.value; // compila só porque o tipo foi estreitado
    expect(value).toBe(3);
  });

  describe("unwrapEither", () => {
    it("devolve o valor de um right", () => {
      expect(unwrapEither(divide(10, 2))).toBe(5);
    });

    it("devolve o erro de um left", () => {
      expect(unwrapEither(divide(10, 0))).toBeInstanceOf(DivisionByZeroError);
    });
  });

  describe("map", () => {
    it("transforma o valor de um right", () => {
      const result = divide(10, 2).map((n) => `${n}!`);
      expect(result.isRight()).toBe(true);
      expect(result.value).toBe("5!");
    });

    it("não chama a função num left e preserva o erro", () => {
      let called = false;
      const result = divide(10, 0).map((n) => {
        called = true;
        return n * 2;
      });

      expect(called).toBe(false);
      expect(result.isLeft()).toBe(true);
      expect(result.value).toBeInstanceOf(DivisionByZeroError);
    });
  });

  describe("combine", () => {
    it("junta todos os valores quando todos são right", () => {
      const result = combine({ a: divide(10, 2), b: right<string>("ok") });

      expect(result.isRight()).toBe(true);
      if (result.isLeft()) return;
      const { a, b }: { a: number; b: string } = result.value; // tipos inferidos
      expect(a).toBe(5);
      expect(b).toBe("ok");
    });

    it("devolve o primeiro left, na ordem das chaves", () => {
      const first = new DivisionByZeroError("primeiro");
      const result = combine({
        a: right<number>(1),
        b: left<Error>(first),
        c: left<Error>(new Error("segundo")),
      });

      expect(result.isLeft()).toBe(true);
      expect(result.value).toBe(first);
    });

    it("com objeto vazio devolve right vazio", () => {
      const result = combine({});
      expect(result.isRight()).toBe(true);
      expect(result.value).toEqual({});
    });
  });

  it("distingue left e right mesmo quando L e R são do mesmo tipo", () => {
    const result: Either<string, string> = left("erro");
    if (result.isRight()) throw new Error("esperava left");
    expect(result._tag).toBe("left");
  });
});
