import * as SwitchPrimitive from '@radix-ui/react-switch'
import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const switchStyles = tv({
  slots: {
    root: [
      'inline-flex shrink-0 cursor-pointer items-center rounded-full bg-border p-[3px] transition-colors',
      'outline-none focus-visible:ring-2 focus-visible:ring-accent/60 data-[state=checked]:bg-accent',
      'disabled:cursor-not-allowed disabled:opacity-40',
    ],
    thumb: 'block rounded-full bg-fg transition-transform data-[state=unchecked]:translate-x-0',
  },
  variants: {
    size: {
      md: { root: 'h-[22px] w-10', thumb: 'size-4 data-[state=checked]:translate-x-[18px]' },
      /** Compacto, para tabelas. */
      sm: { root: 'h-5 w-9', thumb: 'size-3.5 data-[state=checked]:translate-x-4' },
    },
  },
  defaultVariants: { size: 'md' },
})

export type SwitchProps = ComponentProps<typeof SwitchPrimitive.Root> & VariantProps<typeof switchStyles>

/** Liga/desliga; use `checked` + `onCheckedChange` (ou `defaultChecked`) e um `aria-label` ou `<label htmlFor>`. */
export function Switch({ size, className, ...props }: SwitchProps) {
  const styles = switchStyles({ size })
  return (
    <SwitchPrimitive.Root className={styles.root({ className })} {...props}>
      <SwitchPrimitive.Thumb className={styles.thumb()} />
    </SwitchPrimitive.Root>
  )
}
