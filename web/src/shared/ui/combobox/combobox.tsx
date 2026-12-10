import * as PopoverPrimitive from '@radix-ui/react-popover'
import {
  createContext,
  use,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { tv } from '../../lib/tv'
import { SearchInput, type SearchInputProps } from '../search-input'

const combobox = tv({
  slots: {
    anchor: 'w-full',
    content: [
      'z-50 flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) max-w-155 flex-col gap-0.5 overflow-y-auto',
      'rounded-lg border border-white/10 bg-surface-raised p-1.5 shadow-[0_12px_32px_#00000066] outline-none',
    ],
    label: 'px-2.5 py-2 font-ui text-xs text-muted',
    list: 'flex flex-col gap-0.5',
    option: 'cursor-pointer rounded outline-none aria-disabled:cursor-default',
    empty: 'px-2.5 py-3 font-ui text-caption text-muted',
  },
})

const styles = combobox()

type ComboboxContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  listId: string
  activeId: string | null
  setActiveId: (id: string | null) => void
  anchorRef: RefObject<HTMLDivElement | null>
}

const ComboboxContext = createContext<ComboboxContextValue | null>(null)

function useCombobox() {
  const ctx = use(ComboboxContext)
  if (!ctx) throw new Error('Combobox.* deve ser usado dentro de <Combobox.Root>')
  return ctx
}

type ComboboxRootProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}

/** Busca com lista de opções flutuante (padrão ARIA combobox + listbox). */
function ComboboxRoot({ open: controlled, defaultOpen = false, onOpenChange, children }: ComboboxRootProps) {
  const [internal, setInternal] = useState(defaultOpen)
  const [activeId, setActiveId] = useState<string | null>(null)
  const listId = useId()
  const anchorRef = useRef<HTMLDivElement>(null)
  const open = controlled ?? internal

  const setOpen = (next: boolean) => {
    if (controlled === undefined) setInternal(next)
    if (!next) setActiveId(null)
    onOpenChange?.(next)
  }

  return (
    <ComboboxContext value={{ open, setOpen, listId, activeId, setActiveId, anchorRef }}>
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        {children}
      </PopoverPrimitive.Root>
    </ComboboxContext>
  )
}

function enabledOptions(listId: string) {
  const list = document.getElementById(listId)
  return Array.from(list?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? [])
}

/** Campo de busca (SearchInput `field`) que abre a lista; ↑/↓ navegam, Enter escolhe, Esc fecha. */
function ComboboxInput({ onKeyDown, onChange, ...props }: SearchInputProps) {
  const { open, setOpen, listId, activeId, setActiveId, anchorRef } = useCombobox()

  const move = (delta: 1 | -1) => {
    const options = enabledOptions(listId)
    if (options.length === 0) return
    const index = options.findIndex((option) => option.id === activeId)
    const next =
      index === -1 ? (delta > 0 ? 0 : options.length - 1) : (index + delta + options.length) % options.length
    setActiveId(options[next].id)
    options[next].scrollIntoView({ block: 'nearest' })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (open) move(1)
      else setOpen(true)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      move(-1)
    } else if (event.key === 'Enter' && open && activeId) {
      event.preventDefault()
      document.getElementById(activeId)?.click()
    }
  }

  return (
    <PopoverPrimitive.Anchor asChild>
      <div ref={anchorRef} className={styles.anchor()}>
        <SearchInput
          variant="field"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && activeId ? activeId : undefined}
          {...props}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            onChange?.(event)
            setActiveId(null)
            setOpen(true)
          }}
        />
      </div>
    </PopoverPrimitive.Anchor>
  )
}

/** Painel flutuante; o foco continua no campo enquanto ele está aberto. */
function ComboboxContent({
  className,
  align = 'start',
  sideOffset = 6,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onInteractOutside,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  const { anchorRef } = useCombobox()
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={styles.content({ className })}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          onOpenAutoFocus?.(event)
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onCloseAutoFocus?.(event)
        }}
        onInteractOutside={(event) => {
          if (anchorRef.current?.contains(event.target as Node)) event.preventDefault()
          onInteractOutside?.(event)
        }}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

/** Cabeçalho do painel (ex.: "3 resultados para “tên”"). */
function ComboboxLabel({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.label({ className })} {...props} />
}

function ComboboxList({ className, ...props }: ComponentProps<'div'>) {
  const { listId } = useCombobox()
  return <div id={listId} role="listbox" className={styles.list({ className })} {...props} />
}

type ComboboxOptionProps = Omit<ComponentProps<'div'>, 'onSelect'> & {
  onSelect?: () => void
  disabled?: boolean
}

/** Opção da lista; marca `data-active` quando destacada (teclado ou mouse) para o conteúdo estilizar com `in-data-active:`. */
function ComboboxOption({
  id,
  onSelect,
  disabled = false,
  className,
  onClick,
  onMouseDown,
  onMouseMove,
  ...props
}: ComboboxOptionProps) {
  const generatedId = useId()
  const optionId = id ?? generatedId
  const { activeId, setActiveId } = useCombobox()
  const active = activeId === optionId

  return (
    <div
      id={optionId}
      role="option"
      aria-selected={active}
      aria-disabled={disabled || undefined}
      data-active={active || undefined}
      className={styles.option({ className })}
      onMouseDown={(event) => {
        // Mantém o foco no campo de busca.
        event.preventDefault()
        onMouseDown?.(event)
      }}
      onMouseMove={(event) => {
        if (!disabled && !active) setActiveId(optionId)
        onMouseMove?.(event)
      }}
      onClick={(event) => {
        onClick?.(event)
        if (!disabled) onSelect?.()
      }}
      {...props}
    />
  )
}

function ComboboxEmpty({ className, ...props }: ComponentProps<'p'>) {
  return <p className={styles.empty({ className })} {...props} />
}

export const Combobox = {
  Root: ComboboxRoot,
  Input: ComboboxInput,
  Content: ComboboxContent,
  Label: ComboboxLabel,
  List: ComboboxList,
  Option: ComboboxOption,
  Empty: ComboboxEmpty,
}
