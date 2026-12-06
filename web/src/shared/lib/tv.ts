import { createTV, createTwMerge, type TWMergeConfig } from 'tailwind-variants/config'

/**
 * Ensina o merger os tokens customizados do tema (globals.css), para que
 * `text-h1` seja tratado como tamanho de fonte e não como cor
 * (senão `text-h1 text-fg` descartaria um dos dois).
 */
const twMergeConfig: TWMergeConfig = {
  extend: {
    theme: {
      text: [
        'display',
        'h1',
        'h2',
        'h3',
        'title',
        'price',
        'body-lg',
        'body',
        'eyebrow',
        'caption',
        'label',
      ],
    },
  },
}

export const tv = createTV({ twMergeConfig })

const merge = createTwMerge(twMergeConfig)

/** Junta classes resolvendo conflitos com a mesma config dos componentes. */
export function cn(...classes: Array<string | false | null | undefined>) {
  return merge(classes.filter(Boolean).join(' '))
}

export type { VariantProps } from 'tailwind-variants'
