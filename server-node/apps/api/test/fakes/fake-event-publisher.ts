import type {
  EventPublisher,
  OutboundMessage,
} from "@/application/ports/event-publisher";

/**
 * EventPublisher em memória: guarda o que foi "confirmado" pelo broker.
 * `failWhen` simula o broker recusando (ou fora do ar) para as mensagens escolhidas.
 */
export class FakeEventPublisher implements EventPublisher {
  readonly published: OutboundMessage[] = [];
  failWhen: (message: OutboundMessage) => boolean = () => false;

  publish(message: OutboundMessage): Promise<void> {
    if (this.failWhen(message)) {
      return Promise.reject(new Error("RabbitMQ indisponível"));
    }
    this.published.push(message);
    return Promise.resolve();
  }
}
