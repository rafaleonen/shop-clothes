import { tv } from '../../lib/tv'

/**
 * Caixa dos controles de formulário ("Input" no design): bg #07070B, borda #1F1F28, radius 4,
 * padding horizontal 14, foco em accent e borda de erro quando o controle está `aria-invalid`.
 * Compartilhada por Input, Textarea, SearchInput (field) e Select (field).
 */
export const fieldControl = tv({
  base: [
    'flex w-full rounded border border-border bg-bg px-3.5 font-sans text-sm text-fg transition-colors',
    'focus-within:border-accent has-[[aria-invalid=true]]:border-danger aria-invalid:border-danger',
    'has-disabled:cursor-not-allowed has-disabled:opacity-50',
  ],
})

/** Texto digitado: Manrope 14 / 600; placeholder 14 / 400 #5A5A66. */
export const fieldText =
  'min-w-0 flex-1 bg-transparent font-semibold text-fg outline-none placeholder:font-normal placeholder:text-placeholder disabled:cursor-not-allowed'
