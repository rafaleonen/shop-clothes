import { Plus } from 'lucide-react'
import { useState, type ComponentProps, type KeyboardEvent } from 'react'
import { tv } from '../../lib/tv'

const addValueInput = tv({
  slots: {
    root: [
      'flex w-50 items-center gap-2 rounded border border-dashed border-border px-3 py-2 transition-colors',
      'focus-within:border-accent focus-within:border-solid',
    ],
    icon: 'size-3.5 shrink-0 text-muted',
    input: 'min-w-0 flex-1 bg-transparent font-sans text-[13px] text-fg outline-none placeholder:text-muted',
  },
})

const styles = addValueInput()

export type AddValueInputProps = Omit<ComponentProps<'input'>, 'value' | 'defaultValue' | 'onChange'> & {
  /** Chamado com o texto (sem espaços nas pontas) ao pressionar Enter; o campo é limpo em seguida. */
  onAdd: (value: string) => void
  containerClassName?: string
}

/** Campo tracejado para incluir um novo valor numa lista (ex.: "Adicionar cor"). */
export function AddValueInput({ onAdd, containerClassName, className, onKeyDown, ...props }: AddValueInputProps) {
  const [value, setValue] = useState('')

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event)
    if (event.key !== 'Enter' || event.defaultPrevented) return
    event.preventDefault()
    const trimmed = value.trim()
    if (!trimmed) return
    onAdd(trimmed)
    setValue('')
  }

  return (
    <label className={styles.root({ className: containerClassName })}>
      <Plus aria-hidden className={styles.icon()} />
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        enterKeyHint="done"
        className={styles.input({ className })}
        {...props}
      />
    </label>
  )
}
