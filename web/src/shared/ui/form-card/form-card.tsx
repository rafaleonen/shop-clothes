import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const formCard = tv({
  slots: {
    root: 'flex flex-col gap-5 rounded-lg border border-border bg-surface p-6',
    header: 'flex flex-col gap-1',
    title: 'font-display text-title text-fg',
    description: 'font-ui text-caption text-muted',
  },
})

const styles = formCard()

/** Bloco de formulário com título; os campos entram como filhos depois do `Header`. */
function FormCardRoot({ className, ...props }: ComponentProps<'section'>) {
  return <section className={styles.root({ className })} {...props} />
}

function FormCardHeader({ className, ...props }: ComponentProps<'header'>) {
  return <header className={styles.header({ className })} {...props} />
}

function FormCardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={styles.title({ className })} {...props} />
}

function FormCardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={styles.description({ className })} {...props} />
}

export const FormCard = {
  Root: FormCardRoot,
  Header: FormCardHeader,
  Title: FormCardTitle,
  Description: FormCardDescription,
}
