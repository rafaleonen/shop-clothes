import { Minus, Plus } from 'lucide-react'
import { createContext, use, useState, type ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const quantityStepper = tv({
  slots: {
    root: 'inline-flex items-center rounded border border-border',
    button: [
      'inline-flex size-10 cursor-pointer items-center justify-center text-muted outline-none',
      'hover:text-fg focus-visible:text-fg disabled:cursor-not-allowed disabled:text-disabled-text',
    ],
    icon: 'size-4',
    value: 'inline-flex size-10 items-center justify-center font-display text-[15px] font-semibold text-fg tabular-nums',
  },
})

const styles = quantityStepper()

type StepperContextValue = {
  value: number
  min: number
  max: number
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
}

function QuantityStepperRoot({
  value: controlled,
  defaultValue = 1,
  onValueChange,
  min = 1,
  max = Number.POSITIVE_INFINITY,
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
    <StepperContext value={{ value, min, max, setValue }}>
      <div role="group" aria-label="Quantidade" className={styles.root({ className })} {...props} />
    </StepperContext>
  )
}

function QuantityStepperDecrement({ className, ...props }: ComponentProps<'button'>) {
  const { value, min, setValue } = useStepper()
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
  const { value, max, setValue } = useStepper()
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

function QuantityStepperValue({ className, ...props }: ComponentProps<'output'>) {
  const { value } = useStepper()
  return (
    <output aria-live="polite" className={styles.value({ className })} {...props}>
      {value}
    </output>
  )
}

export const QuantityStepper = {
  Root: QuantityStepperRoot,
  Decrement: QuantityStepperDecrement,
  Value: QuantityStepperValue,
  Increment: QuantityStepperIncrement,
}
