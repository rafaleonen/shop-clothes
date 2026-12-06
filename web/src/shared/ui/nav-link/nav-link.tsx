import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const navLink = tv({
  base: 'font-sans text-[15px] transition-colors outline-none focus-visible:underline',
  variants: {
    active: {
      true: 'font-bold text-fg',
      false: 'text-muted hover:text-fg',
    },
  },
  defaultVariants: { active: false },
})

export type NavLinkProps = ComponentProps<'a'> & VariantProps<typeof navLink>

export function NavLink({ active, className, ...props }: NavLinkProps) {
  return (
    <a
      aria-current={active ? 'page' : undefined}
      className={navLink({ active, className })}
      {...props}
    />
  )
}
