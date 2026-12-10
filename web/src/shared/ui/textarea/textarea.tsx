import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { useFieldControlProps } from '../field/field-context'
import { fieldControl, fieldText } from '../field/field.styles'

const textarea = tv({
  base: [fieldControl(), fieldText, 'h-26 resize-y py-3 focus:border-accent'],
})

export type TextareaProps = ComponentProps<'textarea'>

/** Área de texto com o visual dos campos; herda `id`, `required` e hint do `Field.Root`. */
export function Textarea({ className, ...props }: TextareaProps) {
  return <textarea className={textarea({ className })} {...useFieldControlProps(props)} />
}
