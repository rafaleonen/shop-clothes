import { Search } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'
import { useFieldControlProps } from '../field/field-context'
import { fieldControl, fieldText } from '../field/field.styles'

const searchInput = tv({
  slots: {
    root: 'group/search flex items-center',
    icon: 'size-4 shrink-0 transition-colors',
    input: 'w-full min-w-0 bg-transparent font-sans text-fg outline-none',
  },
  variants: {
    variant: {
      /** Busca de barra de ferramentas (listas do painel). */
      toolbar: {
        root: 'w-70 gap-2 rounded border border-border px-3.5 py-2.5 focus-within:border-accent/60',
        icon: 'text-muted',
        input: 'text-[13px] placeholder:text-muted',
      },
      /** Busca como campo de formulário ("Search Field" no design), para usar dentro de `Field.Root`. */
      field: {
        root: [fieldControl(), 'h-11 gap-2.5'],
        icon: 'text-muted group-focus-within/search:text-accent-soft',
        input: fieldText,
      },
    },
  },
  defaultVariants: { variant: 'toolbar' },
})

export type SearchInputProps = ComponentProps<'input'> &
  VariantProps<typeof searchInput> & { containerClassName?: string }

export function SearchInput({ variant, className, containerClassName, type = 'search', ...props }: SearchInputProps) {
  const styles = searchInput({ variant })
  return (
    <label className={styles.root({ className: containerClassName })}>
      <Search aria-hidden className={styles.icon()} />
      <input type={type} className={styles.input({ className })} {...useFieldControlProps(props)} />
    </label>
  )
}
