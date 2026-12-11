import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { statusLabels, type TagStatus } from './status'

const statusTag = tv({
  slots: {
    root: 'inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-ui text-xs font-semibold',
    dot: 'size-1.5 shrink-0 rounded-full bg-current',
  },
  variants: {
    status: {
      pendente: { root: 'bg-amber-500/12 text-pendente' },
      pago: { root: 'bg-cyan/12 text-pago' },
      falhou: { root: 'bg-danger/12 text-falhou' },
      enviado: { root: 'bg-accent/12 text-enviado' },
      entregue: { root: 'bg-positivo-kpi/12 text-entregue' },
      'entrega-falhou': { root: 'bg-danger/12 text-falhou' },
      estornado: { root: 'bg-white/5 text-muted' },
      ativo: { root: 'bg-positivo-kpi/12 text-entregue' },
      rascunho: { root: 'bg-amber-500/12 text-pendente' },
      arquivado: { root: 'bg-white/5 text-muted' },
    } satisfies Record<TagStatus, { root: string }>,
  },
  defaultVariants: { status: 'pendente' },
})

export type StatusTagProps = ComponentProps<'span'> & { status: TagStatus }

export function StatusTag({ status, className, children, ...props }: StatusTagProps) {
  const styles = statusTag({ status })
  return (
    <span className={styles.root({ className })} {...props}>
      <span aria-hidden className={styles.dot()} />
      {children ?? statusLabels[status]}
    </span>
  )
}
