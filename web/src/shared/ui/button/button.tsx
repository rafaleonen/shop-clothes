import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const button = tv({
  slots: {
    root: [
      'inline-flex items-center justify-center gap-2 border border-transparent font-sans text-fg',
      'cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
      'disabled:cursor-not-allowed disabled:border-border disabled:bg-white/[0.03] disabled:text-disabled-text',
    ],
    icon: 'shrink-0',
  },
  variants: {
    variant: {
      primary: { root: 'bg-accent font-bold hover:bg-accent/90' },
      secondary: { root: 'border-outline bg-transparent font-semibold hover:bg-white/5' },
    },
    size: {
      lg: { root: 'rounded-lg px-8 py-[18px] text-base', icon: 'size-[18px]' },
      sm: { root: 'rounded px-4 py-[9px] text-[13px]', icon: 'size-4' },
      xs: { root: 'rounded px-3.5 py-[7px] text-[13px]', icon: 'size-3.5' },
    },
  },
  defaultVariants: { variant: 'primary', size: 'lg' },
})

type ButtonVariants = VariantProps<typeof button>

export type ButtonProps = ComponentProps<'button'> & ButtonVariants

export function Button({ variant, size, className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={button({ variant, size }).root({ className })} {...props} />
}

export type ButtonIconProps = ComponentProps<'span'> & Pick<ButtonVariants, 'size'>

/** Envolve um ícone (ex.: lucide) dimensionando-o conforme o tamanho do botão. */
export function ButtonIcon({ size, className, ...props }: ButtonIconProps) {
  return (
    <span
      aria-hidden
      className={button({ size }).icon({ className: ['inline-flex [&>svg]:size-full', className] })}
      {...props}
    />
  )
}
