import { Search } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const searchInput = tv({
  slots: {
    root: [
      'flex w-70 items-center gap-2 rounded border border-border px-3.5 py-2.5',
      'focus-within:border-accent/60',
    ],
    icon: 'size-4 shrink-0 text-muted',
    input: 'w-full min-w-0 bg-transparent font-sans text-[13px] text-fg outline-none placeholder:text-muted',
  },
})

const styles = searchInput()

export type SearchInputProps = ComponentProps<'input'> & { containerClassName?: string }

export function SearchInput({ className, containerClassName, type = 'search', ...props }: SearchInputProps) {
  return (
    <label className={styles.root({ className: containerClassName })}>
      <Search aria-hidden className={styles.icon()} />
      <input type={type} className={styles.input({ className })} {...props} />
    </label>
  )
}
