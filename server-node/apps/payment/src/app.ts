import { setTimeout as sleep } from "node:timers/promises";
import express, { type Express } from "express";
import { pinoHttp } from "pino-http";
import type { PaymentGateway } from "@/gateway/payment-gateway";
import { errorHandler, sendError } from "@/http/errors";
import { paymentsRouter } from "@/http/payments.routes";
import { refundsRouter } from "@/http/refunds.routes";
import type { Logger } from "@/shared/logger";

export interface AppDeps {
  gateway: PaymentGateway;
  logger: Logger;
  /** Espera antes de tratar cada POST. */
  latencyMs: number;
  retryAfterSeconds: number;
}

export function createApp({ gateway, logger, latencyMs, retryAfterSeconds }: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));
  app.use(express.json());

  if (latencyMs > 0) {
    app.use(async (req, _res, next) => {
      if (req.method === "POST") await sleep(latencyMs);
      next();
    });
  }

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/payments", paymentsRouter(gateway, retryAfterSeconds));
  app.use("/refunds", refundsRouter(gateway, retryAfterSeconds));

  app.use((_req, res) => {
    sendError(res, 404, "NOT_FOUND", "Rota não encontrada.");
  });
  app.use(errorHandler(logger));

  return app;
}
