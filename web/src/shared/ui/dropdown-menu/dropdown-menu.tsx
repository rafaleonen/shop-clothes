import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu'
import { Check } from 'lucide-react'
import type { ComponentProps } from 'react'
import { menu, type MenuTone } from '../menu/menu.styles'

const menuStyles = menu()

function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = 'start',
  ...props
}: ComponentProps<typeof DropdownPrimitive.Content>) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        sideOffset={sideOffset}
        align={align}
        className={menuStyles.content({ className: ['min-w-56', className] })}
        {...props}
      />
    </DropdownPrimitive.Portal>
  )
}

type DropdownMenuItemProps = ComponentProps<typeof DropdownPrimitive.Item> & { tone?: MenuTone }

function DropdownMenuItem({ tone, className, children, ...props }: DropdownMenuItemProps) {
  const s = menu({ tone })
  return (
    <DropdownPrimitive.Item className={s.item({ className })} {...props}>
      {tone && <span aria-hidden className={s.dot()} />}
      {children}
    </DropdownPrimitive.Item>
  )
}

type DropdownMenuRadioItemProps = ComponentProps<typeof DropdownPrimitive.RadioItem> & { tone?: MenuTone }

function DropdownMenuRadioItem({ tone, className, children, ...props }: DropdownMenuRadioItemProps) {
  const s = menu({ tone })
  return (
    <DropdownPrimitive.RadioItem className={s.item({ className })} {...props}>
      {tone && <span aria-hidden className={s.dot()} />}
      <span className={s.itemText()}>{children}</span>
      <DropdownPrimitive.ItemIndicator className={s.itemIndicator()}>
        <Check aria-hidden className="size-full" />
      </DropdownPrimitive.ItemIndicator>
    </DropdownPrimitive.RadioItem>
  )
}

function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof DropdownPrimitive.Label>) {
  return <DropdownPrimitive.Label className={menuStyles.label({ className })} {...props} />
}

function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof DropdownPrimitive.Separator>) {
  return <DropdownPrimitive.Separator className={menuStyles.separator({ className })} {...props} />
}

export const DropdownMenu = {
  Root: DropdownPrimitive.Root,
  Trigger: DropdownPrimitive.Trigger,
  Content: DropdownMenuContent,
  Item: DropdownMenuItem,
  RadioGroup: DropdownPrimitive.RadioGroup,
  RadioItem: DropdownMenuRadioItem,
  Label: DropdownMenuLabel,
  Separator: DropdownMenuSeparator,
}
