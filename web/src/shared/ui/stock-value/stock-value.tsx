import { TriangleAlert } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const stockValue = tv({
  slots: {
    root: 'inline-flex items-center gap-1.5 tabular-nums',
    icon: 'size-3.5 shrink-0',
  },
  variants: {
    tone: {
      neutral: { root: 'text-fg' },
      /** Abaixo do estoque mínimo: mostra o alerta. */
      low: { root: 'text-falhou' },
      /** A caminho (compras em trânsito). */
      incoming: { root: 'text-pago' },
      /** Entrada / delta positivo. */
      positive: { root: 'text-entregue' },
      /** Saída / delta negativo. */
      negative: { root: 'text-falhou' },
    },
    size: {
      md: { root: 'font-display text-[15px] font-bold' },
      sm: { root: 'font-ui text-xs font-semibold' },
    },
  },
  compoundVariants: [{ tone: 'incoming', size: 'md', class: { root: 'font-semibold' } }],
  defaultVariants: { tone: 'neutral', size: 'md' },
})

export type StockValueProps = ComponentProps<'span'> & VariantProps<typeof stockValue>

/** Número de estoque colorido pelo significado (baixo, a caminho, entrada, saída). */
export function StockValue({ tone, size, className, children, ...props }: StockValueProps) {
  const styles = stockValue({ tone, size })
  return (
    <span className={styles.root({ className })} {...props}>
      {tone === 'low' && <TriangleAlert aria-label="Abaixo do mínimo" className={styles.icon()} />}
      {children}
    </span>
  )
}
