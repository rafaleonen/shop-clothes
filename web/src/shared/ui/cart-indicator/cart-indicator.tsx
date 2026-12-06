import { ShoppingCart } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const cartIndicator = tv({
  slots: {
    root: 'inline-flex cursor-pointer items-center gap-1.5 text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
    icon: 'size-[22px]',
    count: 'font-ui text-sm font-semibold text-accent',
  },
})

const styles = cartIndicator()

export type CartIndicatorProps = ComponentProps<'button'> & { count: number }

export function CartIndicator({ count, className, type = 'button', ...props }: CartIndicatorProps) {
  return (
    <button
      type={type}
      aria-label={`Carrinho, ${count} ${count === 1 ? 'item' : 'itens'}`}
      className={styles.root({ className })}
      {...props}
    >
      <ShoppingCart aria-hidden className={styles.icon()} />
      <span className={styles.count()}>({count})</span>
    </button>
  )
}
