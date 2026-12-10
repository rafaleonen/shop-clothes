import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const colorSwatch = tv({
  base: 'inline-block shrink-0 rounded-full border border-white/25',
  variants: {
    size: {
      sm: 'size-3',
      md: 'size-3.5',
      lg: 'size-4',
    },
  },
  defaultVariants: { size: 'md' },
})

export type ColorSwatchProps = Omit<ComponentProps<'span'>, 'color'> &
  VariantProps<typeof colorSwatch> & {
    /** Cor CSS vinda dos dados (ex.: hex da variante). */
    color: string
    /** Nome da cor para leitores de tela; sem ele, a amostra é decorativa. */
    label?: string
  }

/** Círculo com a cor de uma variante (usado em chips, variações e tabelas). */
export function ColorSwatch({ color, label, size, className, style, ...props }: ColorSwatchProps) {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={colorSwatch({ size, className })}
      style={{ backgroundColor: color, ...style }}
      {...props}
    />
  )
}
