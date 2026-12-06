import { tv, type VariantProps } from '../../lib/tv'

/** Estilos compartilhados entre Select e DropdownMenu ("Dropdown Menu" no design). */
export const menu = tv({
  slots: {
    content: [
      'z-50 flex min-w-(--radix-select-trigger-width) flex-col gap-0.5 overflow-hidden rounded-lg border border-border bg-surface p-1.5',
      'shadow-[0_2px_4px_#00000008,0_12px_32px_#0000000f]',
    ],
    item: [
      'relative flex w-full cursor-pointer items-center gap-2.5 rounded px-2.5 py-[9px] font-sans text-[13px] font-medium text-text-secondary outline-none select-none',
      'data-highlighted:bg-white/5 data-highlighted:text-fg',
      'data-[state=checked]:bg-accent-12 data-[state=checked]:font-semibold data-[state=checked]:text-fg',
      'data-disabled:cursor-not-allowed data-disabled:opacity-50',
    ],
    itemText: 'flex-1 truncate',
    itemIndicator: 'ml-auto inline-flex size-3.5 shrink-0 text-accent',
    dot: 'size-2 shrink-0 rounded-full',
    label: 'px-2.5 pt-1 pb-0.5 font-ui text-xs text-muted',
    separator: 'my-1 h-px bg-border',
  },
  variants: {
    tone: {
      success: { dot: 'bg-entregue' },
      danger: { dot: 'bg-danger' },
      warning: { dot: 'bg-pendente' },
      neutral: { dot: 'bg-muted' },
      accent: { dot: 'bg-accent' },
    },
  },
  defaultVariants: { tone: 'neutral' },
})

export type MenuTone = NonNullable<VariantProps<typeof menu>['tone']>
