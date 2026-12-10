import { ArrowRight } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { tv } from '../../lib/tv'

const resultRow = tv({
  slots: {
    root: 'flex w-full items-center justify-between gap-4 border-b border-border pb-3.5',
    label: 'font-sans text-sm font-normal text-text-secondary',
    values: 'flex items-center gap-2.5 tabular-nums',
    before: 'font-display text-base font-semibold text-muted',
    arrow: 'size-3.5 text-muted',
    after: 'font-display text-[22px] leading-none font-bold text-fg',
  },
})

const styles = resultRow()

export type ResultRowProps = Omit<ComponentProps<'div'>, 'children'> & {
  label: ReactNode
  before: ReactNode
  after: ReactNode
}

/** Resultado de um ajuste: rótulo e valor antes → depois. */
export function ResultRow({ label, before, after, className, ...props }: ResultRowProps) {
  return (
    <div className={styles.root({ className })} {...props}>
      <span className={styles.label()}>{label}</span>
      <span className={styles.values()}>
        <span className="sr-only">de</span>
        <span className={styles.before()}>{before}</span>
        <ArrowRight aria-hidden className={styles.arrow()} />
        <span className="sr-only">para</span>
        <span className={styles.after()}>{after}</span>
      </span>
    </div>
  )
}
