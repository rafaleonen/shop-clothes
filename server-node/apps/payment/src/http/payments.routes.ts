import { Router } from "express";
import type { PaymentGateway } from "@/gateway/payment-gateway";
import {
  sendError,
  sendIdempotencyConflict,
  sendUnavailable,
  sendValidationError,
} from "./errors";
import { createPaymentBody, idempotencyKeyHeader, parseTraceparent } from "./schemas";

export function paymentsRouter(gateway: PaymentGateway, retryAfterSeconds: number): Router {
  const router = Router();

  router.post("/", (req, res) => {
    const key = idempotencyKeyHeader.safeParse(req.header("idempotency-key"));
    if (!key.success) {
      sendValidationError(res, "header.Idempotency-Key", key.error);
      return;
    }
    const body = createPaymentBody.safeParse(req.body);
    if (!body.success) {
      sendValidationError(res, "body", body.error);
      return;
    }

    const result = gateway.createPayment(key.data, body.data, parseTraceparent(req.header("traceparent")));
    switch (result.kind) {
      case "idempotency_conflict":
        sendIdempotencyConflict(res);
        return;
      case "unavailable":
        sendUnavailable(res, retryAfterSeconds);
        return;
      case "accepted":
        if (result.replayed) res.setHeader("Idempotent-Replayed", "true");
        res.status(202).json(result.resource);
    }
  });

  router.get("/:id", (req, res) => {
    const payment = gateway.findPayment(req.params.id);
    if (!payment) {
      sendError(res, 404, "PAYMENT_NOT_FOUND", "Pagamento não encontrado.");
      return;
    }
    res.json(payment);
  });

  return router;
}
