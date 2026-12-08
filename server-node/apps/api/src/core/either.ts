/**
 * Either: o resultado de uma operação que pode falhar, sem lançar exceção.
 *   - Left  → erro    (por convenção, o "lado esquerdo" é a falha)
 *   - Right → sucesso ("right" também significa "certo")
 *
 * Uso:
 *   function dividir(a: number, b: number): Either<DivisaoPorZeroError, number> {
 *     if (b === 0) return left(new DivisaoPorZeroError());
 *     return right(a / b);
 *   }
 *
 *   const result = dividir(10, 2);
 *   if (result.isLeft()) return reply.status(400).send(result.value); // value: DivisaoPorZeroError
 *   result.value; // value: number
 */
export class Left<L, R> {
  /** Discriminante: sem ele Left e Right têm o mesmo formato e o TS não os distingue. */
  readonly _tag = "left" as const;

  constructor(readonly value: L) {}

  isLeft(): this is Left<L, R> {
    return true;
  }

  isRight(): this is Right<L, R> {
    return false;
  }

  /** Left passa direto: não há valor de sucesso para transformar. */
  map<U>(_fn: (value: R) => U): Either<L, U> {
    return new Left<L, U>(this.value);
  }
}

export class Right<L, R> {
  readonly _tag = "right" as const;

  constructor(readonly value: R) {}

  isLeft(): this is Left<L, R> {
    return false;
  }

  isRight(): this is Right<L, R> {
    return true;
  }

  /** Transforma o valor de sucesso. */
  map<U>(fn: (value: R) => U): Either<L, U> {
    return new Right<L, U>(fn(this.value));
  }
}

export type Either<L, R> = Left<L, R> | Right<L, R>;

export const left = <L, R = never>(value: L): Either<L, R> => new Left(value);

export const right = <R, L = never>(value: R): Either<L, R> => new Right(value);

/**
 * Devolve o valor guardado, seja erro (Left) ou sucesso (Right).
 * O tipo de retorno é L | R: para saber qual dos dois veio, cheque isLeft()/isRight() antes.
 */
export const unwrapEither = <L, R>(either: Either<L, R>): L | R =>
  either.value;

type LeftOf<E> = E extends Left<infer L, unknown> ? L : never;
type RightOf<E> = E extends Right<unknown, infer R> ? R : never;

/**
 * Junta vários Either num só: devolve o primeiro Left (na ordem das chaves)
 * ou um Right com todos os valores.
 *
 *   const input = combine({ name: ProductName.of(body.name), sku: Sku.of(body.sku) })
 *   if (input.isLeft()) return input // InvalidValueError
 *   input.value.name // ProductName
 */
export function combine<T extends Record<string, Either<unknown, unknown>>>(
  eithers: T,
): Either<LeftOf<T[keyof T]>, { [K in keyof T]: RightOf<T[K]> }> {
  const values: Record<string, unknown> = {};
  for (const [key, either] of Object.entries(eithers)) {
    if (either.isLeft()) return left(either.value as LeftOf<T[keyof T]>);
    values[key] = either.value;
  }
  return right(values as { [K in keyof T]: RightOf<T[K]> });
}
