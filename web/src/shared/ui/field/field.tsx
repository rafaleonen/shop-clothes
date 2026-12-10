import { useId, type ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { FieldContext, useField } from './field-context'

const field = tv({
  slots: {
    root: 'flex flex-col gap-2',
    label: 'inline-flex gap-1 font-ui text-xs font-semibold text-text-secondary',
    required: 'text-falhou',
    hint: 'font-ui text-xs text-muted',
  },
  variants: {
    invalid: {
      true: { hint: 'text-falhou' },
    },
  },
})

type FieldRootProps = ComponentProps<'div'> & {
  /** Id do controle; gerado automaticamente quando omitido. */
  controlId?: string
  required?: boolean
  invalid?: boolean
}

function FieldRoot({ controlId, required = false, invalid = false, className, ...props }: FieldRootProps) {
  const generated = useId()
  const id = controlId ?? generated
  return (
    <FieldContext value={{ id, hintId: `${id}-hint`, required, invalid }}>
      <div className={field().root({ className })} {...props} />
    </FieldContext>
  )
}

function FieldLabel({ className, children, ...props }: ComponentProps<'label'>) {
  const { id, required } = useField()
  const styles = field()
  return (
    <label htmlFor={id} className={styles.label({ className })} {...props}>
      {children}
      {required && (
        <span aria-hidden className={styles.required()}>
          *
        </span>
      )}
    </label>
  )
}

/** Texto de apoio abaixo do controle; vira mensagem de erro quando o `Root` é `invalid`. */
function FieldHint({ className, ...props }: ComponentProps<'p'>) {
  const { hintId, invalid } = useField()
  return <p id={hintId} className={field({ invalid }).hint({ className })} {...props} />
}

export const Field = {
  Root: FieldRoot,
  Label: FieldLabel,
  Hint: FieldHint,
}
