import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { tv } from '../../lib/tv'
import { menu, type MenuTone } from '../menu/menu.styles'

const select = tv({
  slots: {
    field: 'flex flex-col gap-1.5',
    label: 'font-ui text-xs text-muted',
    trigger: [
      'inline-flex w-full items-center gap-2.5 rounded border border-white/15 bg-white/5 px-3.5 py-[11px]',
      'cursor-pointer font-sans text-[13px] font-semibold text-fg outline-none',
      'focus-visible:border-accent/60 data-placeholder:text-muted',
      'disabled:cursor-not-allowed disabled:opacity-50',
    ],
    icon: 'size-4 shrink-0 text-muted',
    value: 'flex-1 truncate text-left',
  },
})

const styles = select()
const menuStyles = menu()

/** Wrapper com label acima do campo ("Label acima: Instrument Sans 12 #8B8B96"). */
function SelectField({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.field({ className })} {...props} />
}

function SelectLabel({ className, ...props }: ComponentProps<'label'>) {
  return <label className={styles.label({ className })} {...props} />
}

type SelectTriggerProps = ComponentProps<typeof SelectPrimitive.Trigger> & {
  /** Ícone à esquerda (ex.: <User />, <CreditCard />). */
  icon?: ReactNode
}

function SelectTrigger({ icon, className, children, ...props }: SelectTriggerProps) {
  return (
    <SelectPrimitive.Trigger className={styles.trigger({ className })} {...props}>
      {icon && (
        <span aria-hidden className={styles.icon({ className: 'inline-flex [&>svg]:size-full' })}>
          {icon}
        </span>
      )}
      <span className={styles.value()}>{children}</span>
      <SelectPrimitive.Icon asChild>
        <ChevronDown aria-hidden className={styles.icon()} />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  position = 'popper',
  sideOffset = 6,
  ...props
}: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={sideOffset}
        className={menuStyles.content({ className })}
        {...props}
      >
        <SelectPrimitive.Viewport className="flex flex-col gap-0.5">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

type SelectItemProps = ComponentProps<typeof SelectPrimitive.Item> & {
  /** Mostra um dot de status antes do texto. */
  tone?: MenuTone
}

function SelectItem({ tone, className, children, ...props }: SelectItemProps) {
  const s = menu({ tone })
  return (
    <SelectPrimitive.Item className={s.item({ className })} {...props}>
      {tone && <span aria-hidden className={s.dot()} />}
      <SelectPrimitive.ItemText asChild>
        <span className={s.itemText()}>{children}</span>
      </SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className={s.itemIndicator()}>
        <Check aria-hidden className="size-full" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

function SelectGroupLabel({ className, ...props }: ComponentProps<typeof SelectPrimitive.Label>) {
  return <SelectPrimitive.Label className={menuStyles.label({ className })} {...props} />
}

function SelectSeparator({ className, ...props }: ComponentProps<typeof SelectPrimitive.Separator>) {
  return <SelectPrimitive.Separator className={menuStyles.separator({ className })} {...props} />
}

export const Select = {
  Root: SelectPrimitive.Root,
  Field: SelectField,
  Label: SelectLabel,
  Trigger: SelectTrigger,
  Value: SelectPrimitive.Value,
  Content: SelectContent,
  Group: SelectPrimitive.Group,
  GroupLabel: SelectGroupLabel,
  Item: SelectItem,
  Separator: SelectSeparator,
}
