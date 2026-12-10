import { X } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { ColorSwatch } from '../color-swatch'

const optionChip = tv({
  slots: {
    root: 'inline-flex items-center gap-2 rounded border border-white/15 bg-white/5 py-2 pr-2.5 pl-3 font-sans text-[13px] font-semibold text-fg',
    remove: [
      'inline-flex size-3.5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted',
      'outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60',
    ],
    removeIcon: 'size-full',
  },
})

const styles = optionChip()

export type OptionChipProps = ComponentProps<'span'> & {
  /** Cor da amostra exibida antes do texto (chips de cor). */
  swatch?: string
  /** Mostra o botão de remover. */
  onRemove?: () => void
  /** Nome usado no `aria-label` do botão de remover; padrão: o texto do chip, se for string. */
  removeLabel?: string
}

/** Valor de opção de variante (cor, tamanho), opcionalmente removível. */
export function OptionChip({ swatch, onRemove, removeLabel, className, children, ...props }: OptionChipProps) {
  const name = removeLabel ?? (typeof children === 'string' ? children : 'opção')
  return (
    <span className={styles.root({ className })} {...props}>
      {swatch && <ColorSwatch color={swatch} />}
      {children}
      {onRemove && (
        <button type="button" aria-label={`Remover ${name}`} onClick={onRemove} className={styles.remove()}>
          <X aria-hidden className={styles.removeIcon()} />
        </button>
      )}
    </span>
  )
}
