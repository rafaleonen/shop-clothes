import { ChevronDown } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const orderCard = tv({
  slots: {
    root: 'flex w-full flex-col overflow-hidden rounded-lg border border-border bg-surface',
    header: 'flex w-full items-center gap-8 px-7 py-[22px]',
    id: 'flex min-w-0 flex-1 flex-col gap-1',
    title: 'font-display text-h3 text-fg',
    meta: 'font-ui text-caption text-muted',
    total: 'shrink-0 font-display text-price text-fg',
    toggle: [
      'group/toggle inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded border border-border text-muted',
      'outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60',
    ],
    toggleIcon: 'size-[18px] transition-transform group-aria-expanded/toggle:rotate-180',
    body: 'border-t border-border px-7 py-[22px]',
  },
  variants: {
    open: {
      true: { root: 'border-accent/35' },
    },
  },
})

const styles = orderCard()

type OrderCardRootProps = ComponentProps<'article'> & {
  /** Destaca a borda quando o pedido está expandido. */
  open?: boolean
}

function OrderCardRoot({ open = false, className, ...props }: OrderCardRootProps) {
  return <article className={orderCard({ open }).root({ className })} {...props} />
}

function OrderCardHeader({ className, ...props }: ComponentProps<'header'>) {
  return <header className={styles.header({ className })} {...props} />
}

function OrderCardId({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.id({ className })} {...props} />
}

function OrderCardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return <h3 className={styles.title({ className })} {...props} />
}

function OrderCardMeta({ className, ...props }: ComponentProps<'p'>) {
  return <p className={styles.meta({ className })} {...props} />
}

function OrderCardTotal({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.total({ className })} {...props} />
}

type OrderCardToggleProps = ComponentProps<'button'> & { expanded?: boolean }

function OrderCardToggle({ expanded = false, className, ...props }: OrderCardToggleProps) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={expanded ? 'Recolher pedido' : 'Expandir pedido'}
      className={styles.toggle({ className })}
      {...props}
    >
      <ChevronDown aria-hidden className={styles.toggleIcon()} />
    </button>
  )
}

/** Conteúdo expandido do pedido (itens, timeline…). */
function OrderCardBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.body({ className })} {...props} />
}

export const OrderCard = {
  Root: OrderCardRoot,
  Header: OrderCardHeader,
  Id: OrderCardId,
  Title: OrderCardTitle,
  Meta: OrderCardMeta,
  Total: OrderCardTotal,
  Toggle: OrderCardToggle,
  Body: OrderCardBody,
}
