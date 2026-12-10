import { ChevronRight } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const breadcrumb = tv({
  slots: {
    root: 'font-ui text-[13px]',
    list: 'flex items-center gap-1.5',
    item: 'inline-flex items-center',
    link: 'rounded-sm text-muted transition-colors outline-none hover:text-text-secondary focus-visible:ring-2 focus-visible:ring-accent/60',
    separator: 'inline-flex text-muted',
    separatorIcon: 'size-3.5',
    page: 'text-text-secondary',
  },
})

const styles = breadcrumb()

function BreadcrumbRoot({ className, children, 'aria-label': label = 'Trilha de navegação', ...props }: ComponentProps<'nav'>) {
  return (
    <nav aria-label={label} className={styles.root({ className })} {...props}>
      <ol className={styles.list()}>{children}</ol>
    </nav>
  )
}

function BreadcrumbItem({ className, ...props }: ComponentProps<'li'>) {
  return <li className={styles.item({ className })} {...props} />
}

/** Link de um nível anterior; para o React Router, combine com `useRouterLink` (href + onClick). */
function BreadcrumbLink({ className, ...props }: ComponentProps<'a'>) {
  return <a className={styles.link({ className })} {...props} />
}

function BreadcrumbSeparator({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li role="presentation" aria-hidden className={styles.separator({ className })} {...props}>
      <ChevronRight className={styles.separatorIcon()} />
    </li>
  )
}

/** Página atual (último item). */
function BreadcrumbPage({ className, ...props }: ComponentProps<'span'>) {
  return <span aria-current="page" className={styles.page({ className })} {...props} />
}

export const Breadcrumb = {
  Root: BreadcrumbRoot,
  Item: BreadcrumbItem,
  Link: BreadcrumbLink,
  Separator: BreadcrumbSeparator,
  Page: BreadcrumbPage,
}
