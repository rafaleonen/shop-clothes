export type OrderStatus = 'pendente' | 'pago' | 'falhou' | 'enviado' | 'entregue'

export const statusLabels: Record<OrderStatus, string> = {
  pendente: 'Pendente',
  pago: 'Pago',
  falhou: 'Pagamento Falhou',
  enviado: 'Enviado',
  entregue: 'Entregue',
}
