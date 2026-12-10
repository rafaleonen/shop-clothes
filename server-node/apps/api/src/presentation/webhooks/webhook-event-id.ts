import { v5 as uuidv5 } from "uuid";

/** Namespace fixo dos ids de webhook. Não mude: as notificações já registradas deixariam de bater. */
const WEBHOOK_NAMESPACE = "8b2e4f6a-1c3d-4e5f-8a7b-9c0d1e2f3a4b";

/**
 * O `Webhook-Id` do provedor (ex.: `evt_<uuid>` do payment) → UUID v5 determinístico, para a
 * inbox (`inbox_messages.message_id` é `uuid`). O mesmo id sempre dá o mesmo UUID: um reenvio
 * da notificação cai como duplicata. Prefixar com o provedor evita colisão entre provedores.
 */
export function webhookEventId(provider: string, webhookId: string): string {
  return uuidv5(`${provider}:${webhookId}`, WEBHOOK_NAMESPACE);
}
