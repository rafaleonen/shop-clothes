import { describe, expect, it } from "vitest";
import { delayBuckets, pickBucket } from "./delay-buckets";

describe("delayBuckets", () => {
  it("3 a 5 min de 30 em 30 s", () => {
    expect(delayBuckets(180_000, 300_000, 30_000)).toEqual([180, 210, 240, 270, 300]);
  });

  it("o máximo sempre entra, mesmo fora do degrau", () => {
    expect(delayBuckets(180_000, 300_000, 50_000)).toEqual([180, 230, 280, 300]);
  });

  it("min = max: um balde só", () => {
    expect(delayBuckets(1000, 1000, 30_000)).toEqual([1]);
  });

  it.each([
    [300_000, 180_000, 30_000],
    [180_000, 300_000, 0],
  ])("faixa inválida (%i..%i, passo %i) → RangeError", (min, max, step) => {
    expect(() => delayBuckets(min, max, step)).toThrow(RangeError);
  });
});

describe("pickBucket", () => {
  const buckets = [180, 210, 240, 270, 300];

  it.each([
    [0, 180],
    [0.19, 180],
    [0.2, 210],
    [0.5, 240],
    [0.99, 300],
  ])("random %d → %i", (random, expected) => {
    expect(pickBucket(buckets, () => random)).toBe(expected);
  });

  it("random = 1 (fora do contrato) não estoura o índice", () => {
    expect(pickBucket(buckets, () => 1)).toBe(300);
  });

  it("sem baldes → RangeError", () => {
    expect(() => pickBucket([], () => 0)).toThrow(RangeError);
  });
});
