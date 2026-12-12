/**
 * Value object: definido pelos seus valores, sem identidade, imutável.
 *
 * - Os props são congelados (deep freeze em objetos e arrays simples).
 * - equals() compara por valor e exige que seja o mesmo tipo:
 *   um Email("a@b.com") não é igual a um Username("a@b.com").
 * - Para "mudar" um VO, crie outro (ex.: workingHours.addHours() retorna um novo).
 * - Valide no construtor ou num static create(): um VO nunca existe inválido.
 */
export abstract class ValueObject<Props extends object> {
  protected readonly props: Readonly<Props>;

  protected constructor(props: Props) {
    this.props = deepFreeze({ ...props });
  }

  equals(other?: ValueObject<Props> | null): boolean {
    if (other === null || other === undefined) return false;
    if (other === this) return true;
    if (other.constructor !== this.constructor) return false;
    return deepEqual(this.props, other.props);
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;

  // VO dentro de VO (ex.: Address dentro de EmergencyContact)
  if (a instanceof ValueObject && b instanceof ValueObject) return a.equals(b);

  if (a instanceof Date && b instanceof Date)
    return a.getTime() === b.getTime();

  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length === b.length && a.every((value, i) => deepEqual(value, b[i]))
    );
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (key) => Object.hasOwn(b, key) && deepEqual(a[key], b[key]),
    );
  }

  return false;
}

function deepFreeze<T>(value: T): T {
  if (Array.isArray(value) || isPlainObject(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
