import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { useFieldControlProps } from '../field/field-context'
import { fieldControl, fieldText } from '../field/field.styles'

const input = tv({
  slots: {
    root: [fieldControl(), 'group/input h-11 items-center gap-2.5'],
    control: ['h-full', fieldText],
    prefix: 'shrink-0 font-ui text-sm font-semibold text-muted',
    suffix: 'shrink-0 font-ui text-[13px] text-muted',
    icon: 'inline-flex size-4 shrink-0 text-muted transition-colors group-focus-within/input:text-accent-soft [&>svg]:size-full',
  },
})

const styles = input()

/** Caixa do campo; recebe `Input.Icon`, `Input.Prefix`, `Input.Control` e `Input.Suffix` na ordem desejada. */
function InputRoot({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.root({ className })} {...props} />
}

/** O `<input>`; herda `id`, `required` e `aria-describedby` do `Field.Root`, se houver. */
function InputControl({ className, ...props }: ComponentProps<'input'>) {
  return <input className={styles.control({ className })} {...useFieldControlProps(props)} />
}

/** Texto fixo antes do valor (ex.: "R$"). */
function InputPrefix({ className, ...props }: ComponentProps<'span'>) {
  return <span aria-hidden className={styles.prefix({ className })} {...props} />
}

/** Unidade após o valor (ex.: "un."). */
function InputSuffix({ className, ...props }: ComponentProps<'span'>) {
  return <span aria-hidden className={styles.suffix({ className })} {...props} />
}

/** Ícone à esquerda (lucide); fica roxo quando o campo está em foco. */
function InputIcon({ className, ...props }: ComponentProps<'span'>) {
  return <span aria-hidden className={styles.icon({ className })} {...props} />
}

export const Input = {
  Root: InputRoot,
  Control: InputControl,
  Prefix: InputPrefix,
  Suffix: InputSuffix,
  Icon: InputIcon,
}
