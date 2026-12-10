import type { ErrorRequestHandler, Response } from "express";
import type { z } from "zod";
import type { Logger } from "@/shared/logger";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "IDEMPOTENCY_KEY_REUSED"
  | "PAYMENT_NOT_FOUND"
  | "PAYMENT_ALREADY_REFUNDED"
  | "REFUND_NOT_FOUND"
  | "GATEWAY_UNAVAILABLE"
  | "NOT_FOUND"
  | "INTERNAL_ERROR";

/** Corpo de erro do contrato: `{ code, message }`. */
export function sendError(res: Response, status: number, code: ErrorCode, message: string): void {
  res.status(status).json({ code, message });
}

export function sendValidationError(res: Response, location: string, error: z.ZodError): void {
  const details = error.issues
    .map((issue) => `${[location, ...issue.path.map(String)].join(".")}: ${issue.message}`)
    .join("; ");
  sendError(res, 400, "VALIDATION_ERROR", details);
}

export function sendUnavailable(res: Response, retryAfterSeconds: number): void {
  res.setHeader("Retry-After", String(retryAfterSeconds));
  sendError(res, 503, "GATEWAY_UNAVAILABLE", "Gateway indisponível. Repita com a mesma Idempotency-Key.");
}

export function sendIdempotencyConflict(res: Response): void {
  sendError(res, 409, "IDEMPOTENCY_KEY_REUSED", "Idempotency-Key já usada com outro corpo.");
}

function isBodyParseError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "type" in error && error.type === "entity.parse.failed";
}

/** Último middleware: JSON malformado → 400; o resto é bug → 500 com log. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
    if (isBodyParseError(error)) {
      sendError(res, 400, "VALIDATION_ERROR", "Corpo não é um JSON válido.");
      return;
    }
    logger.error({ err: error }, "http.unhandled_error");
    sendError(res, 500, "INTERNAL_ERROR", "Erro interno.");
  };
}
