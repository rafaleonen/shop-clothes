import { pino } from "pino";
import type { WebhookEvent, WebhookNotifier } from "@/gateway/types";
import type { Clock } from "@/shared/clock";
import type { IdGenerator, IdPrefix } from "@/shared/ids";
import type { Scheduler } from "@/shared/scheduler";

export const silentLogger = pino({ level: "silent" });

/** Relógio controlado pelo teste. */
export class FakeClock implements Clock {
  constructor(private current = new Date("2026-01-01T10:00:00.000Z")) {}

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

/** `pay_1`, `pay_2`, `evt_1`... (um contador por prefixo). */
export function sequentialIds(): IdGenerator {
  const counters = new Map<IdPrefix, number>();
  return (prefix) => {
    const next = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, next);
    return `${prefix}_${next}`;
  };
}

/** Guarda as tarefas; o teste decide quando rodar (`runNext` / `runAll`). */
export class ManualScheduler implements Scheduler {
  readonly tasks: { delayMs: number; task: () => void | Promise<void> }[] = [];

  schedule(delayMs: number, task: () => void | Promise<void>): void {
    this.tasks.push({ delayMs, task });
  }

  get delays(): number[] {
    return this.tasks.map((t) => t.delayMs);
  }

  async runNext(): Promise<number> {
    const next = this.tasks.shift();
    if (!next) throw new Error("Nenhuma tarefa agendada");
    await next.task();
    return next.delayMs;
  }

  /** Roda até a fila esvaziar (inclusive as tarefas agendadas pelas que rodaram). */
  async runAll(): Promise<void> {
    while (this.tasks.length > 0) await this.runNext();
  }

  cancelAll(): number {
    const pending = this.tasks.length;
    this.tasks.length = 0;
    return pending;
  }
}

export class SpyWebhookNotifier implements WebhookNotifier {
  readonly sent: { event: WebhookEvent; traceparent: string | undefined }[] = [];

  send(event: WebhookEvent, traceparent?: string): void {
    this.sent.push({ event, traceparent });
  }
}
