import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const historyItem = tv({
  slots: {
    root: 'flex w-full items-center gap-3',
    icon: 'inline-flex size-8 shrink-0 items-center justify-center rounded border border-border bg-white/[0.03] text-muted [&>svg]:size-3.5',
    content: 'flex min-w-0 flex-1 flex-col gap-0.5',
    title: 'truncate font-sans text-[13px] font-semibold text-fg',
    date: 'font-ui text-xs text-muted',
  },
})

const styles = historyItem()

/** Item de histórico (movimentação de estoque); use dentro de `<ul>`/`<ol>`. Quantidade: `StockValue`. */
function HistoryItemRoot({ className, ...props }: ComponentProps<'li'>) {
  return <li className={styles.root({ className })} {...props} />
}

function HistoryItemIcon({ className, ...props }: ComponentProps<'span'>) {
  return <span aria-hidden className={styles.icon({ className })} {...props} />
}

function HistoryItemContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.content({ className })} {...props} />
}

function HistoryItemTitle({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.title({ className })} {...props} />
}

function HistoryItemDate({ className, ...props }: ComponentProps<'time'>) {
  return <time className={styles.date({ className })} {...props} />
}

export const HistoryItem = {
  Root: HistoryItemRoot,
  Icon: HistoryItemIcon,
  Content: HistoryItemContent,
  Title: HistoryItemTitle,
  Date: HistoryItemDate,
}
