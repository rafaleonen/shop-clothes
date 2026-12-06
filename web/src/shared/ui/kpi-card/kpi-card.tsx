import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const kpiCard = tv({
  slots: {
    root: 'flex w-65 flex-col gap-2.5 rounded-lg border border-border bg-bg p-5',
    label: 'font-ui text-[13px] text-muted',
    row: 'flex items-center gap-2.5',
    value: 'font-display text-[28px] font-bold text-fg',
    delta: 'font-ui text-xs font-semibold',
  },
  variants: {
    trend: {
      up: { delta: 'text-positivo-kpi' },
      down: { delta: 'text-danger' },
    },
  },
  defaultVariants: { trend: 'up' },
})

const styles = kpiCard()

function KpiCardRoot({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.root({ className })} {...props} />
}

function KpiCardLabel({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.label({ className })} {...props} />
}

/** Linha que alinha Value e Delta. */
function KpiCardRow({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.row({ className })} {...props} />
}

function KpiCardValue({ className, ...props }: ComponentProps<'strong'>) {
  return <strong className={styles.value({ className })} {...props} />
}

type KpiCardDeltaProps = ComponentProps<'span'> & VariantProps<typeof kpiCard>

function KpiCardDelta({ trend, className, ...props }: KpiCardDeltaProps) {
  return <span className={kpiCard({ trend }).delta({ className })} {...props} />
}

export const KpiCard = {
  Root: KpiCardRoot,
  Label: KpiCardLabel,
  Row: KpiCardRow,
  Value: KpiCardValue,
  Delta: KpiCardDelta,
}
