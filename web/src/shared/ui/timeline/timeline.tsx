import { createContext, use, type ComponentProps } from 'react'
import { tv, type VariantProps } from '../../lib/tv'

const timeline = tv({
  slots: {
    root: 'flex flex-col',
    step: 'group/step flex gap-4',
    rail: 'flex w-7 shrink-0 flex-col items-center',
    dot: 'inline-flex size-7 shrink-0 items-center justify-center rounded-full [&>svg]:size-3.5',
    line: 'w-0.5 flex-1 bg-accent/40 group-last/step:hidden',
    content: 'flex min-w-0 flex-1 flex-col gap-1 pt-1 pb-6 group-last/step:pb-0',
    title: 'font-display text-[15px] font-semibold text-fg',
    date: 'font-ui text-[13px] text-muted',
  },
  variants: {
    state: {
      done: { dot: 'bg-accent/18 text-enviado' },
      current: { dot: 'bg-accent text-fg' },
      upcoming: { dot: 'border border-border text-muted', title: 'text-muted' },
    },
  },
  defaultVariants: { state: 'done' },
})

type StepState = NonNullable<VariantProps<typeof timeline>['state']>

const StepContext = createContext<StepState>('done')

function TimelineRoot({ className, ...props }: ComponentProps<'ol'>) {
  return <ol className={timeline().root({ className })} {...props} />
}

type TimelineStepProps = ComponentProps<'li'> & { state?: StepState }

/** Renderiza o trilho (dot + linha) automaticamente; passe o ícone em `Timeline.Icon`. */
function TimelineStep({ state = 'done', className, ...props }: TimelineStepProps) {
  return (
    <StepContext value={state}>
      <li
        aria-current={state === 'current' ? 'step' : undefined}
        className={timeline({ state }).step({ className })}
        {...props}
      />
    </StepContext>
  )
}

function TimelineIcon({ className, children, ...props }: ComponentProps<'span'>) {
  const state = use(StepContext)
  const s = timeline({ state })
  return (
    <span aria-hidden className={s.rail({ className })} {...props}>
      <span className={s.dot()}>{children}</span>
      <span className={s.line()} />
    </span>
  )
}

function TimelineContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={timeline().content({ className })} {...props} />
}

function TimelineTitle({ className, ...props }: ComponentProps<'span'>) {
  const state = use(StepContext)
  return <span className={timeline({ state }).title({ className })} {...props} />
}

function TimelineDate({ className, ...props }: ComponentProps<'time'>) {
  return <time className={timeline().date({ className })} {...props} />
}

export const Timeline = {
  Root: TimelineRoot,
  Step: TimelineStep,
  Icon: TimelineIcon,
  Content: TimelineContent,
  Title: TimelineTitle,
  Date: TimelineDate,
}
