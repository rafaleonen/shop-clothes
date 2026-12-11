import { Minus, Plus } from 'lucide-react'
import { createContext, use, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { tv, type VariantProps } from '../../lib/tv'
import { useFieldControlProps } from '../field/field-context'

const quantityStepper = tv({
  slots: {
    root: 'inline-flex items-center',
    button: [
      'inline-flex cursor-pointer items-center justify-center outline-none',
      'disabled:cursor-not-allowed disabled:text-disabled-text',
    ],
    icon: 'size-4',
    value: 'inline-flex items-center justify-center font-display font-semibold text-fg tabular-nums',
    input: [
      'h-9 w-18 rounded border border-border bg-bg text-center font-display text-[15px] font-bold text-fg tabular-nums',
      'outline-none focus:border-accent',
      '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
    ],
  },
  variants: {
    variant: {
      /** Botões e valor dentro de uma única borda (carrinho). */
      inline: {
        root: 'rounded border border-border',
        button: 'size-10 text-muted hover:text-fg focus-visible:text-fg',
        value: 'size-10 text-[15px]',
      },
      /** Como `inline`, maior ("Quantity Stepper" da página de produto). */
      large: {
        root: 'rounded border border-border',
        button: 'size-14 text-muted hover:text-fg focus-visible:text-fg',
        value: 'size-14 text-lg',
      },
      /** Botões separados e valor editável ("Qty Input Group" no design). */
      input: {
        root: 'gap-1.5',
        button: [
          'size-9 rounded border border-border bg-white/[0.03] text-text-secondary',
          'hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60',
        ],
      },
      /** Caixa única com o visual dos campos de formulário e valor editável ("Quantity Stepper" do ajuste de estoque). */
      field: {
        root: 'rounded border border-border bg-bg focus-within:border-accent',
        button: 'size-11 rounded text-text-secondary hover:text-fg focus-visible:text-fg',
        input: 'h-11 rounded-none border-y-0 bg-transparent text-base focus:border-border',
      },
    },
  },
  defaultVariants: { variant: 'inline' },
})

type StepperVariant = NonNullable<VariantProps<typeof quantityStepper>['variant']>

type StepperContextValue = {
  value: number
  min: number
  max: number
  variant: StepperVariant
  setValue: (value: number) => void
}

const StepperContext = createContext<StepperContextValue | null>(null)

function useStepper() {
  const ctx = use(StepperContext)
  if (!ctx) throw new Error('QuantityStepper.* deve ser usado dentro de <QuantityStepper.Root>')
  return ctx
}

type QuantityStepperRootProps = Omit<ComponentProps<'div'>, 'defaultValue'> & {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  min?: number
  max?: number
  variant?: StepperVariant
}

function QuantityStepperRoot({
  value: controlled,
  defaultValue = 1,
  onValueChange,
  min = 1,
  max = Number.POSITIVE_INFINITY,
  variant = 'inline',
  className,
  ...props
}: QuantityStepperRootProps) {
  const [internal, setInternal] = useState(defaultValue)
  const value = controlled ?? internal

  const setValue = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next))
    if (controlled === undefined) setInternal(clamped)
    onValueChange?.(clamped)
  }

  return (
    <StepperContext value={{ value, min, max, variant, setValue }}>
      <div
        role="group"
        aria-label="Quantidade"
        className={quantityStepper({ variant }).root({ className })}
        {...props}
      />
    </StepperContext>
  )
}

function QuantityStepperDecrement({ className, ...props }: ComponentProps<'button'>) {
  const { value, min, variant, setValue } = useStepper()
  const styles = quantityStepper({ variant })
  return (
    <button
      type="button"
      aria-label="Diminuir quantidade"
      disabled={value <= min}
      onClick={() => setValue(value - 1)}
      className={styles.button({ className })}
      {...props}
    >
      <Minus aria-hidden className={styles.icon()} />
    </button>
  )
}

function QuantityStepperIncrement({ className, ...props }: ComponentProps<'button'>) {
  const { value, max, variant, setValue } = useStepper()
  const styles = quantityStepper({ variant })
  return (
    <button
      type="button"
      aria-label="Aumentar quantidade"
      disabled={value >= max}
      onClick={() => setValue(value + 1)}
      className={styles.button({ className })}
      {...props}
    >
      <Plus aria-hidden className={styles.icon()} />
    </button>
  )
}

/** Valor somente leitura (variantes `inline` e `large`). */
function QuantityStepperValue({ className, ...props }: ComponentProps<'output'>) {
  const { value, variant } = useStepper()
  return (
    <output aria-live="polite" className={quantityStepper({ variant }).value({ className })} {...props}>
      {value}
    </output>
  )
}

type QuantityStepperInputProps = Omit<ComponentProps<'input'>, 'value' | 'defaultValue' | 'type'>

/** Valor editável (variantes `input` e `field`); aplica min/max ao sair do campo ou com Enter. */
function QuantityStepperInput({ className, onBlur, onKeyDown, ...props }: QuantityStepperInputProps) {
  const { value, min, max, variant, setValue } = useStepper()
  const [draft, setDraft] = useState<string | null>(null)

  const commit = () => {
    if (draft === null) return
    const parsed = Number.parseInt(draft, 10)
    setValue(Number.isNaN(parsed) ? value : parsed)
    setDraft(null)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit()
    if (event.key === 'Escape') setDraft(null)
    onKeyDown?.(event)
  }

  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label="Quantidade"
      min={min}
      max={Number.isFinite(max) ? max : undefined}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => {
        commit()
        onBlur?.(event)
      }}
      onKeyDown={handleKeyDown}
      className={quantityStepper({ variant }).input({ className })}
      {...useFieldControlProps(props)}
    />
  )
}

export const QuantityStepper = {
  Root: QuantityStepperRoot,
  Decrement: QuantityStepperDecrement,
  Value: QuantityStepperValue,
  Input: QuantityStepperInput,
  Increment: QuantityStepperIncrement,
}
