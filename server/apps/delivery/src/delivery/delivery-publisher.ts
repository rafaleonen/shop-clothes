import type { OutgoingMessage } from "@/messaging/amqp-message";
import type { DeliveryRoutingKey } from "@/messaging/topology";

/** O que os handlers precisam publicar. Adaptador: RabbitMqDeliveryPublisher; nos testes, um fake. */
export interface DeliveryPublisher {
  /** Publica um fato na exchange `delivery` (a api consome em `api.delivery-status`). */
  publishFact(routingKey: DeliveryRoutingKey, message: OutgoingMessage): Promise<void>;
  /** Põe a mensagem na fila de espera de `delaySeconds`; ao expirar, ela chega em `delivery.deliver`. */
  scheduleDelivery(delaySeconds: number, message: OutgoingMessage): Promise<void>;
}
