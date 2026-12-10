import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { IconButton } from '../icon-button'

const pagination = tv({
  base: 'flex items-center gap-2',
})

function PaginationRoot({ className, 'aria-label': label = 'Paginação', ...props }: ComponentProps<'nav'>) {
  return <nav aria-label={label} className={pagination({ className })} {...props} />
}

type PaginationButtonProps = Omit<ComponentProps<'button'>, 'children'>

function PaginationPrevious({ 'aria-label': label = 'Página anterior', ...props }: PaginationButtonProps) {
  return (
    <IconButton tone="primary" size="md" aria-label={label} {...props}>
      <ChevronLeft aria-hidden />
    </IconButton>
  )
}

function PaginationNext({ 'aria-label': label = 'Próxima página', ...props }: PaginationButtonProps) {
  return (
    <IconButton tone="primary" size="md" aria-label={label} {...props}>
      <ChevronRight aria-hidden />
    </IconButton>
  )
}

export const Pagination = {
  Root: PaginationRoot,
  Previous: PaginationPrevious,
  Next: PaginationNext,
}
