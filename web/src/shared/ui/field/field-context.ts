import { createContext, use } from 'react'

export type FieldContextValue = {
  /** Id do controle (input, textarea, trigger do select). */
  id: string
  /** Id do hint, usado em `aria-describedby`. */
  hintId: string
  required: boolean
  invalid: boolean
}

export const FieldContext = createContext<FieldContextValue | null>(null)

/** Contexto do `Field.Root` mais próximo, ou `null` quando o controle é usado solto. */
export function useFieldContext() {
  return use(FieldContext)
}

export function useField() {
  const ctx = use(FieldContext)
  if (!ctx) throw new Error('Field.* deve ser usado dentro de <Field.Root>')
  return ctx
}

/** Props de acessibilidade que um controle herda do `Field.Root` (as explícitas têm prioridade). */
export function useFieldControlProps<T extends { id?: string; required?: boolean; 'aria-describedby'?: string; 'aria-invalid'?: boolean | 'true' | 'false' | 'grammar' | 'spelling' }>(props: T) {
  const field = useFieldContext()
  if (!field) return props
  return {
    ...props,
    id: props.id ?? field.id,
    required: props.required ?? (field.required || undefined),
    'aria-describedby': props['aria-describedby'] ?? field.hintId,
    'aria-invalid': props['aria-invalid'] ?? (field.invalid || undefined),
  }
}
