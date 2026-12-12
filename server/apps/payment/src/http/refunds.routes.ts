import { Router } from "express";
import type { PaymentGateway } from "@/gateway/payment-gateway";
import {
  sendError,
  sendIdempotencyConflict,
  sendUnavailable,
  sendValidationError,
} from "./errors";
import { createRefundBody, idempotencyKeyHeader, parseTraceparent } from "./schemas";

export function refundsRouter(gateway: PaymentGateway, retryAfterSeconds: number): Router {
  const router = Router();

  router.post("/", (req, res) => {
    const key = idempotencyKeyHeader.safeParse(req.header("idempotency-key"));
    if (!key.success) {
      sendValidationError(res, "header.Idempotency-Key", key.error);
      return;
    }
    const body = createRefundBody.safeParse(req.body);
    if (!body.success) {
      sendValidationError(res, "body", body.error);
      return;
    }

    const result = gateway.createRefund(key.data, body.data, parseTraceparent(req.header("traceparent")));
    switch (result.kind) {
      case "idempotency_conflict":
        sendIdempotencyConflict(res);
        return;
      case "unavailable":
        sendUnavailable(res, retryAfterSeconds);
        return;
      case "payment_not_found":
        sendError(res, 404, "PAYMENT_NOT_FOUND", "Pagamento inexistente ou não aprovado.");
        return;
      case "payment_already_refunded":
        sendError(res, 409, "PAYMENT_ALREADY_REFUNDED", "O pagamento já foi estornado.");
        return;
      case "amount_mismatch":
        sendError(
          res,
          400,
          "VALIDATION_ERROR",
          `body.amountCents: o simulador só estorna o valor total (${result.expectedCents}).`,
        );
        return;
      case "accepted":
        if (result.replayed) res.setHeader("Idempotent-Replayed", "true");
        res.status(202).json(result.resource);
    }
  });

  router.get("/:id", (req, res) => {
    const refund = gateway.findRefund(req.params.id);
    if (!refund) {
      sendError(res, 404, "REFUND_NOT_FOUND", "Estorno não encontrado.");
      return;
    }
    res.json(refund);
  });

  return router;
}
