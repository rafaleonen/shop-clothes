import type { OrderStatus } from "../ui";

export type AdminOrder = {
  id: string;
  number: number;
  customer: string;
  /** Data/hora ISO (horário local). */
  createdAt: string;
  /** Total em centavos. */
  total: number;
  status: OrderStatus;
};

export const adminOrders: AdminOrder[] = [
  { "id": "order-4830", "number": 4830, "customer": "Ana Souza", "createdAt": "2026-12-06T11:20:00", "total": 69900, "status": "pago" },
  { "id": "order-4829", "number": 4829, "customer": "Bruno Lima", "createdAt": "2026-12-06T10:24:00", "total": 32900, "status": "pendente" },
  { "id": "order-4828", "number": 4828, "customer": "Carla Dias", "createdAt": "2026-12-05T18:02:00", "total": 29800, "status": "falhou" },
  { "id": "order-4827", "number": 4827, "customer": "Diego Martins", "createdAt": "2026-12-05T09:47:00", "total": 117700, "status": "pago" },
  { "id": "order-4826", "number": 4826, "customer": "Elisa Rocha", "createdAt": "2026-12-04T19:42:00", "total": 16900, "status": "enviado" },
  { "id": "order-4825", "number": 4825, "customer": "Felipe Nunes", "createdAt": "2026-12-04T08:15:00", "total": 79900, "status": "entregue" },
  { "id": "order-4824", "number": 4824, "customer": "Gabriela Alves", "createdAt": "2026-12-03T21:33:00", "total": 44800, "status": "pago" },
  { "id": "order-4823", "number": 4823, "customer": "Henrique Costa", "createdAt": "2026-12-03T14:08:00", "total": 27900, "status": "enviado" },
  { "id": "order-4822", "number": 4822, "customer": "Isabela Freitas", "createdAt": "2026-12-02T16:51:00", "total": 58900, "status": "entregue" },
  { "id": "order-4821", "number": 4821, "customer": "João Pereira", "createdAt": "2026-12-01T12:30:00", "total": 11900, "status": "falhou" }
];
