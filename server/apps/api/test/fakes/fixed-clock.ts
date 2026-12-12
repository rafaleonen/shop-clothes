import type { Clock } from "@/application/ports/clock";

/** Relógio parado num instante: testes determinísticos. */
export class FixedClock implements Clock {
  constructor(private current: Date = new Date("2026-01-01T10:00:00Z")) {}

  now(): Date {
    return this.current;
  }

  set(date: Date): void {
    this.current = date;
  }
}
