import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { useState, type ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const segmentedControl = tv({
  slots: {
    root: 'flex rounded border border-border bg-bg p-1 gap-1',
    item: [
      'inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded px-3 py-2.5',
      'font-sans text-[13px] font-medium text-muted transition-colors outline-none [&>svg]:size-4 [&>svg]:shrink-0',
      'hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60',
      'data-[state=on]:bg-accent data-[state=on]:font-bold data-[state=on]:text-fg',
      'data-disabled:cursor-not-allowed data-disabled:opacity-40',
    ],
  },
})

const styles = segmentedControl()

type SegmentedControlRootProps = Omit<
  ComponentProps<typeof ToggleGroup.Root>,
  'type' | 'value' | 'defaultValue' | 'onValueChange'
> & {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
}

/** Escolha única entre opções lado a lado; sempre mantém uma opção selecionada. */
function SegmentedControlRoot({
  value: controlled,
  defaultValue = '',
  onValueChange,
  className,
  ...props
}: SegmentedControlRootProps) {
  const [internal, setInternal] = useState(defaultValue)
  const value = controlled ?? internal

  const handleValueChange = (next: string) => {
    if (!next) return
    if (controlled === undefined) setInternal(next)
    onValueChange?.(next)
  }

  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={handleValueChange}
      className={styles.root({ className })}
      {...props}
    />
  )
}

/** Opção do controle; aceita um ícone lucide seguido do texto como filhos. */
function SegmentedControlItem({ className, ...props }: ComponentProps<typeof ToggleGroup.Item>) {
  return <ToggleGroup.Item className={styles.item({ className })} {...props} />
}

export const SegmentedControl = {
  Root: SegmentedControlRoot,
  Item: SegmentedControlItem,
}
