import type { OrderMessage } from "./order-messages";
import type { Recipient } from "./recipient-directory";

export type NotificationChannel = "email" | "push";

/** `skipped`: o destinatário não tem endereço neste canal (por exemplo, sem telefone). */
export type SendResult = "sent" | "skipped";

/** Um canal de notificação. Adaptadores: EmailNotifier (nodemailer) e NtfyNotifier. */
export interface Notifier {
  readonly channel: NotificationChannel;
  /** Rejeita em falha transitória (SMTP ou ntfy fora): a mensagem vai para o retry. */
  send(recipient: Recipient, message: OrderMessage): Promise<SendResult>;
}
