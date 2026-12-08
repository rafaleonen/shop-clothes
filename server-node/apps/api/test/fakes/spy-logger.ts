import type { LogContext, Logger } from "@/application/ports/logger";

export interface LoggedEntry {
  level: "debug" | "info" | "warn" | "error";
  message: string;
  ctx: LogContext;
}

/** Logger que só guarda as linhas, para o teste conferir o que foi logado. */
export class SpyLogger implements Logger {
  readonly entries: LoggedEntry[] = [];

  debug(message: string, ctx: LogContext = {}): void {
    this.entries.push({ level: "debug", message, ctx });
  }
  info(message: string, ctx: LogContext = {}): void {
    this.entries.push({ level: "info", message, ctx });
  }
  warn(message: string, ctx: LogContext = {}): void {
    this.entries.push({ level: "warn", message, ctx });
  }
  error(message: string, ctx: LogContext = {}): void {
    this.entries.push({ level: "error", message, ctx });
  }
  child(): Logger {
    return this; // as linhas do filho caem na mesma lista
  }
}
