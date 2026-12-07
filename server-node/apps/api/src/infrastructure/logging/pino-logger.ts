// infrastructure/logging/pino-logger.ts
import pino, { type Logger as PinoInstance, type LoggerOptions } from "pino";
import type { Logger, LogContext } from "@/application/ports/logger";

export interface PinoOptions {
  level: string;
  pretty: boolean;
  service: string;
}

// Fábrica da instância pino. Recebe valores primitivos, NÃO o objeto Config:
// infrastructure não pode importar main (o dependency-cruiser barraria).
export function createPinoInstance({
  level,
  pretty,
  service,
}: PinoOptions): PinoInstance {
  const options: LoggerOptions = {
    level,
    base: { service }, // campo fixo em toda linha
    timestamp: pino.stdTimeFunctions.isoTime, // ISO 8601 em vez de epoch
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "*.password",
        "*.passwordHash",
        "*.refreshToken",
      ],
      censor: "[REDACTED]",
    },
    ...(pretty
      ? {
          transport: {
            target: "pino-pretty",
            options: { colorize: true, translateTime: "SYS:HH:MM:ss.l" },
          },
        }
      : {}),
  };
  return pino(options);
}

// Adaptador: implementa a porta Logger em cima do pino.
export class PinoLogger implements Logger {
  constructor(private readonly base: PinoInstance) {}

  // pino usa (objeto, mensagem); a nossa porta usa (mensagem, contexto)
  debug(message: string, ctx: LogContext = {}) {
    this.base.debug(ctx, message);
  }
  info(message: string, ctx: LogContext = {}) {
    this.base.info(ctx, message);
  }
  warn(message: string, ctx: LogContext = {}) {
    this.base.warn(ctx, message);
  }
  error(message: string, ctx: LogContext = {}) {
    this.base.error(ctx, message);
  }
  child(bindings: LogContext): Logger {
    return new PinoLogger(this.base.child(bindings));
  }
}
