import type { ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const iconButton = tv({
  base: [
    'inline-flex shrink-0 cursor-pointer items-center justify-center rounded border border-border transition-colors',
    'outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed',
  ],
  variants: {
    tone: {
      /** Ações comuns (editar, ajustar, despublicar). */
      neutral: 'bg-white/[0.03] text-text-secondary hover:text-fg disabled:text-disabled-text',
      /** Ações de destaque (registrar entrada, publicar). */
      accent: 'bg-accent/12 text-accent-soft hover:bg-accent/20 disabled:opacity-40',
      /** Ações destrutivas (excluir, remover linha). */
      danger: 'bg-danger/8 text-falhou hover:bg-danger/15 disabled:opacity-40',
      /** Ação principal sem borda (próxima página). */
      primary: [
        'border-transparent bg-accent text-fg hover:bg-accent/90',
        'disabled:border-border disabled:bg-white/[0.03] disabled:text-disabled-text',
      ],
    },
    size: {
      sm: 'size-8.5 [&>svg]:size-4',
      md: 'size-9 [&>svg]:size-[18px]',
    },
  },
  defaultVariants: { tone: 'neutral', size: 'sm' },
})

export type IconButtonProps = ComponentProps<'button'> &
  VariantProps<typeof iconButton> & {
    /** Obrigatório: o botão só tem ícone. */
    'aria-label': string
  }

/** Botão quadrado só com ícone lucide como filho (`<IconButton aria-label="Editar"><Pencil /></IconButton>`). */
export function IconButton({ tone, size, className, type = 'button', ...props }: IconButtonProps) {
  return <button type={type} className={iconButton({ tone, size, className })} {...props} />
}
