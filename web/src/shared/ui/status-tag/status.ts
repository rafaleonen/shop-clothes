export type OrderStatus =
  | 'pendente'
  | 'pago'
  | 'falhou'
  | 'enviado'
  | 'entregue'
  | 'entrega-falhou'
  | 'estornado'

/** Situação de publicação de um produto no catálogo. */
export type PublishStatus = 'ativo' | 'rascunho' | 'arquivado'

export type TagStatus = OrderStatus | PublishStatus

export const statusLabels: Record<TagStatus, string> = {
  pendente: 'Pendente',
  pago: 'Pago',
  falhou: 'Pagamento Falhou',
  enviado: 'Enviado',
  entregue: 'Entregue',
  'entrega-falhou': 'Entrega falhou',
  estornado: 'Estornado',
  ativo: 'Ativo',
  rascunho: 'Rascunho',
  arquivado: 'Arquivado',
}
