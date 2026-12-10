import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const tag = tv({
  base: 'inline-flex items-center gap-1.5 rounded border border-border bg-white/5 px-2.5 py-1 font-ui text-xs font-semibold text-text-secondary',
})

export type TagProps = ComponentProps<'span'>

/** Rótulo neutro, como a categoria de um produto ("Category Tag" no design). */
export function Tag({ className, ...props }: TagProps) {
  return <span className={tag({ className })} {...props} />
}
