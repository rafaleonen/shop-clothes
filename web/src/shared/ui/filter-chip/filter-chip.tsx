import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const filterChip = tv({
  base: [
    'inline-flex cursor-pointer items-center gap-2 rounded border px-[18px] py-2.5 font-sans text-sm font-semibold',
    'transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
  ],
  variants: {
    active: {
      true: 'border-fg bg-fg text-bg',
      false: 'border-border bg-surface text-muted hover:text-fg',
    },
  },
  defaultVariants: { active: false },
})

export type FilterChipProps = ComponentProps<'button'> & VariantProps<typeof filterChip>

export function FilterChip({ active, className, type = 'button', ...props }: FilterChipProps) {
  return (
    <button
      type={type}
      aria-pressed={!!active}
      className={filterChip({ active, className })}
      {...props}
    />
  )
}
