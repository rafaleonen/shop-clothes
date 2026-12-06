import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

/** Abaixo deste percentual o estoque é considerado baixo (fill rosa). */
export const LOW_STOCK_THRESHOLD = 20

const stockProgress = tv({
  slots: {
    root: 'flex w-75 flex-col gap-2',
    header: 'flex items-center justify-between gap-3',
    name: 'truncate font-sans text-[13px] text-fg',
    quantity: 'shrink-0 font-ui text-xs',
    track: 'h-1.5 w-full overflow-hidden rounded-[3px] bg-border',
    fill: 'h-full rounded-[3px] transition-[width]',
  },
  variants: {
    low: {
      true: { quantity: 'text-pink', fill: 'bg-pink' },
      false: { quantity: 'text-muted', fill: 'bg-accent' },
    },
  },
  defaultVariants: { low: false },
})

const styles = stockProgress()

function StockProgressRoot({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.root({ className })} {...props} />
}

function StockProgressHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.header({ className })} {...props} />
}

function StockProgressName({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.name({ className })} {...props} />
}

type StockProgressQuantityProps = ComponentProps<'span'> & { low?: boolean }

function StockProgressQuantity({ low, className, ...props }: StockProgressQuantityProps) {
  return <span className={stockProgress({ low }).quantity({ className })} {...props} />
}

type StockProgressBarProps = Omit<ComponentProps<'div'>, 'children'> & {
  /** Percentual 0–100. */
  value: number
}

function StockProgressBar({ value, className, ...props }: StockProgressBarProps) {
  const pct = Math.min(100, Math.max(0, value))
  const s = stockProgress({ low: pct < LOW_STOCK_THRESHOLD })
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={s.track({ className })}
      {...props}
    >
      <div className={s.fill()} style={{ width: `${pct}%` }} />
    </div>
  )
}

export const StockProgress = {
  Root: StockProgressRoot,
  Header: StockProgressHeader,
  Name: StockProgressName,
  Quantity: StockProgressQuantity,
  Bar: StockProgressBar,
}
