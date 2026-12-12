/**
 * Atrasos possíveis da entrega, em segundos: de `minMs` a `maxMs`, de `stepMs` em `stepMs`
 * (o máximo sempre entra). Cada um vira uma fila de espera (`delivery.wait.{N}s`).
 *
 *   delayBuckets(180_000, 300_000, 30_000) → [180, 210, 240, 270, 300]
 */
export function delayBuckets(minMs: number, maxMs: number, stepMs: number): number[] {
  if (minMs > maxMs || stepMs <= 0) {
    throw new RangeError(`Faixa de atraso inválida: ${minMs}..${maxMs} de ${stepMs} em ${stepMs}`);
  }
  const seconds = new Set<number>();
  for (let ms = minMs; ms < maxMs; ms += stepMs) seconds.add(Math.round(ms / 1000));
  seconds.add(Math.round(maxMs / 1000));
  return [...seconds];
}

/** Sorteia um balde. `random` devolve um número em [0, 1), como Math.random. */
export function pickBucket(buckets: readonly number[], random: () => number = Math.random): number {
  const index = Math.min(Math.floor(random() * buckets.length), buckets.length - 1);
  const bucket = buckets[index];
  if (bucket === undefined) throw new RangeError("Nenhum balde de atraso configurado");
  return bucket;
}
