import { describe, expect, it } from "vitest";
import { UuidIdGenerator } from "./uuid-id-generator";

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Os primeiros 48 bits de um UUID v7 são o timestamp Unix em milissegundos. */
const timestampOf = (uuid: string): number =>
  parseInt(uuid.replace("-", "").slice(0, 12), 16);

describe("UuidIdGenerator", () => {
  const sut = new UuidIdGenerator();

  it("should generate a valid uuid v7", () => {
    expect(sut.generate()).toMatch(UUID_V7);
  });

  it("should generate unique ids", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => sut.generate()));

    expect(ids.size).toBe(1000);
  });

  it("should embed the current time in milliseconds", () => {
    const before = Date.now();
    const id = sut.generate();
    const after = Date.now();

    expect(timestampOf(id)).toBeGreaterThanOrEqual(before);
    expect(timestampOf(id)).toBeLessThanOrEqual(after);
  });

  // Mesmo dentro do mesmo milissegundo: o contador do v7 garante a ordem.
  // É o que permite paginar por id.
  it("should generate time-ordered ids", () => {
    const ids = Array.from({ length: 1000 }, () => sut.generate());

    expect([...ids].sort()).toEqual(ids);
  });
});
