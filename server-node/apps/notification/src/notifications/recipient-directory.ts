/** Quem recebe as notificações de um pedido. */
export interface Recipient {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  /** Só dígitos; define o tópico do ntfy (phone-{phone}). Pode não existir. */
  readonly phone: string | null;
}

/** Porta: o dono de um pedido. Adaptador: PgRecipientDirectory; nos testes, um fake. */
export interface RecipientDirectory {
  /** `null`: o pedido não existe. */
  findByOrderId(orderId: string): Promise<Recipient | null>;
}
