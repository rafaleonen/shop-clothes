import { Check, Plus } from 'lucide-react'
import { createContext, use, type ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const searchResultItem = tv({
  slots: {
    root: 'group/result flex w-full items-center gap-3 rounded px-2.5 py-2 transition-colors',
    thumb: 'size-9 shrink-0 rounded bg-surface object-cover',
    text: 'flex min-w-0 flex-1 flex-col gap-0.5',
    name: 'truncate font-sans text-[13px] font-semibold text-fg',
    meta: 'truncate font-mono text-[11px] text-muted',
    action: [
      'inline-flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1.25 font-ui text-xs font-semibold transition-colors',
      'outline-none focus-visible:ring-2 focus-visible:ring-accent/60 [&>svg]:size-3.5',
    ],
  },
  variants: {
    added: {
      false: {
        root: 'hover:bg-accent/12 focus-within:bg-accent/12',
        action: [
          'cursor-pointer text-accent-soft',
          'group-hover/result:bg-accent group-hover/result:text-fg group-focus-within/result:bg-accent group-focus-within/result:text-fg',
        ],
      },
      /** Item já incluído no lote. */
      true: {
        root: 'bg-surface-raised',
        action: 'cursor-default bg-positivo-kpi/12 text-entregue',
      },
    },
  },
  defaultVariants: { added: false },
})

const SearchResultContext = createContext<boolean | null>(null)

function useAdded() {
  const added = use(SearchResultContext)
  if (added === null) throw new Error('SearchResultItem.* deve ser usado dentro de <SearchResultItem.Root>')
  return added
}

type SearchResultItemRootProps = ComponentProps<'div'> & { added?: boolean }

/** Linha de resultado de busca de produto (ex.: entrada em lote). */
function SearchResultItemRoot({ added = false, className, ...props }: SearchResultItemRootProps) {
  return (
    <SearchResultContext value={added}>
      <div className={searchResultItem({ added }).root({ className })} {...props} />
    </SearchResultContext>
  )
}

function SearchResultItemThumb({ className, alt = '', ...props }: ComponentProps<'img'>) {
  return <img alt={alt} loading="lazy" className={searchResultItem().thumb({ className })} {...props} />
}

function SearchResultItemText({ className, ...props }: ComponentProps<'div'>) {
  return <div className={searchResultItem().text({ className })} {...props} />
}

function SearchResultItemName({ className, ...props }: ComponentProps<'span'>) {
  return <span className={searchResultItem().name({ className })} {...props} />
}

/** SKU e disponibilidade, em fonte mono. */
function SearchResultItemMeta({ className, ...props }: ComponentProps<'span'>) {
  return <span className={searchResultItem().meta({ className })} {...props} />
}

/** "Adicionar" ou, quando o `Root` está `added`, "No lote" (desabilitado). */
function SearchResultItemAction({ className, children, disabled, ...props }: ComponentProps<'button'>) {
  const added = useAdded()
  return (
    <button
      type="button"
      disabled={added || disabled}
      className={searchResultItem({ added }).action({ className })}
      {...props}
    >
      {added ? <Check aria-hidden /> : <Plus aria-hidden />}
      {children ?? (added ? 'No lote' : 'Adicionar')}
    </button>
  )
}

export const SearchResultItem = {
  Root: SearchResultItemRoot,
  Thumb: SearchResultItemThumb,
  Text: SearchResultItemText,
  Name: SearchResultItemName,
  Meta: SearchResultItemMeta,
  Action: SearchResultItemAction,
}
